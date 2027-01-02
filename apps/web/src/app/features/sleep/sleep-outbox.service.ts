import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../../core/configs/api.config';
import { AuthService } from '../../core/services/auth.service';
import { SILENT_API_ERROR } from '../../core/toast/api-error.interceptor';
import { SLEEP_OUTBOX } from './sleep-outbox.config';
import type { SleepOutboxAction, SleepOutboxType } from './sleep-outbox.model';
import { sleepOutboxRequest } from './sleep-outbox.util';
import type { SleepKind } from './sleep.model';

/**
 * Черга дій зі сном. Натискання записується на телефоні з точним часом і одразу видне на екрані,
 * а на сервер іде, щойно той відповість (холодний старт Render, немає мережі).
 *
 * Сервіс глобальний, як `AuthService`: черга одна на застосунок і має пережити перехід між
 * головною та сторінкою сну, а також закриття застосунку (localStorage).
 */
@Injectable({ providedIn: 'root' })
export class SleepOutboxService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  /** Черга належить акаунту: на спільному пристрої чужі дії не надсилаються. */
  private readonly owner = computed(() => this.auth.user()?.userId ?? null);
  private readonly items = linkedSignal<string | null, readonly SleepOutboxAction[]>({
    source: this.owner,
    computation: (owner) => owner ? readStored(owner) : [],
  });
  private flushing = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;

  /** Усі дії, які ще впливають на екран: не надіслані та щойно прийняті. */
  readonly actions = this.items.asReadonly();
  /** Дії, які сервер ще не прийняв. */
  readonly pending = computed(() => this.actions().filter((action) => !action.sentAt));
  /** Збільшується після кожної прийнятої сервером пачки: екрани перечитують огляд. */
  readonly synced = signal(0);
  readonly notice = signal('');
  readonly error = signal('');

  constructor() {
    const retry = () => this.flush();
    const onVisible = () => { if (document.visibilityState === 'visible') this.flush(); };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', onVisible);
    const ready = toObservable(computed(() => !!this.auth.user() && !this.auth.readOnly())).subscribe((canSend) => {
      if (canSend) this.flush();
    });
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', onVisible);
      ready.unsubscribe();
      if (this.retryTimer) clearTimeout(this.retryTimer);
    });
  }

  /** Записує дію з часом натискання (за годинником сервера) і пробує надіслати її одразу. */
  record(type: SleepOutboxType, options: { clockOffsetMs?: number; at?: Date; kind?: SleepKind; sessionId?: string } = {}): void {
    const at = options.at ?? new Date(Date.now() + (options.clockOffsetMs ?? 0));
    const action: SleepOutboxAction = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      at: at.toISOString(),
      ...(options.kind ? { kind: options.kind } : {}),
      ...(options.sessionId ? { sessionId: options.sessionId } : {}),
    };
    this.error.set('');
    this.notice.set('');
    this.update((current) => cancelShortSleep(current, action) ?? [...current, action]);
    this.attempt = 0;
    this.flush();
  }

  dismissMessages(): void {
    this.error.set('');
    this.notice.set('');
  }

  /** Надсилає чергу по одній дії в порядку натискань. */
  flush(): void {
    this.prune();
    if (this.flushing || !this.pending().length || !this.auth.user() || this.auth.readOnly()) return;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.flushing = true;
    void this.drain().finally(() => { this.flushing = false; });
  }

  private async drain(): Promise<void> {
    let sent = 0;
    while (true) {
      const action = this.pending()[0];
      if (!action || this.auth.readOnly()) break;
      const request = sleepOutboxRequest(action);
      try {
        const result = await firstValueFrom(this.http.request<{ resumed?: boolean }>(
          request.method,
          `${API_BASE_URL}${request.path}`,
          { body: request.body, withCredentials: true, context: new HttpContext().set(SILENT_API_ERROR, true) },
        ));
        if (action.type === 'start' && result?.resumed) this.notice.set(SLEEP_OUTBOX.copy.resumed);
        this.update((current) => current.map((item) => item.id === action.id ? { ...item, sentAt: Date.now() } : item));
        sent += 1;
      } catch (error: unknown) {
        if (isRetryable(error)) {
          this.scheduleRetry();
          break;
        }
        // Сервер свідомо відхилив дію (наприклад, сон уже завершив другий з батьків): прибираємо її,
        // щоб вона не блокувала наступні, і кажемо, що саме не збереглося.
        this.update((current) => current.filter((item) => item.id !== action.id));
        // Запису вже немає (повтор після обриву або видалив другий з батьків): саме цього й хотіли.
        if (!isAlreadyDeleted(action, error)) this.error.set(`${SLEEP_OUTBOX.copy.rejected}: ${rejectionMessage(error)}`);
        sent += 1;
      }
    }
    if (sent) {
      this.attempt = 0;
      this.synced.update((value) => value + 1);
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;
    const delays = SLEEP_OUTBOX.retryDelaysMs;
    const delay = delays[Math.min(this.attempt, delays.length - 1)];
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.flush();
    }, delay);
  }

  /** Прибирає прийняті дії після показу та старти, які сервер уже не прийме через вік. */
  private prune(): void {
    const now = Date.now();
    const current = this.items();
    const kept = current.filter((action) => action.sentAt
      ? now - action.sentAt < SLEEP_OUTBOX.sentOverlayMs
      : action.type !== 'start' || now - Date.parse(action.at) < SLEEP_OUTBOX.maxStartAgeMs);
    if (kept.length !== current.length) this.update(() => kept);
  }

  private update(change: (current: readonly SleepOutboxAction[]) => readonly SleepOutboxAction[]): void {
    const next = change(this.items());
    this.items.set(next);
    const owner = this.owner();
    if (owner) writeStored(owner, next);
  }
}

/** Старт і пробудження в межах хвилини, ще не надіслані, сервер не прийме: така пара — скасування. */
function cancelShortSleep(
  current: readonly SleepOutboxAction[],
  action: SleepOutboxAction,
): readonly SleepOutboxAction[] | null {
  if (action.type !== 'stop') return null;
  const last = current.at(-1);
  if (!last || last.type !== 'start' || last.sentAt) return null;
  if (Date.parse(action.at) - Date.parse(last.at) >= SLEEP_OUTBOX.minSessionMs) return null;
  return current.slice(0, -1);
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return true;
  if (error.status === 0 || error.status === 401 || error.status === 408 || error.status === 429) return true;
  if (error.status >= 500) return true;
  // Локальна відмова, поки сесія PWA ще не підтверджена сервером.
  return error.status === 409 && !error.url;
}

function isAlreadyDeleted(action: SleepOutboxAction, error: unknown): boolean {
  return action.type === 'delete' && error instanceof HttpErrorResponse && error.status === 404;
}

function rejectionMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const message = (error.error as { message?: unknown } | null)?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  }
  return 'невідома помилка.';
}

function readStored(owner: string): readonly SleepOutboxAction[] {
  try {
    const raw = localStorage.getItem(SLEEP_OUTBOX.storageKeyPrefix + owner);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isAction) : [];
  } catch {
    return [];
  }
}

function writeStored(owner: string, actions: readonly SleepOutboxAction[]): void {
  try {
    const key = SLEEP_OUTBOX.storageKeyPrefix + owner;
    if (actions.length) localStorage.setItem(key, JSON.stringify(actions));
    else localStorage.removeItem(key);
  } catch {
    // Без сховища черга живе до закриття вкладки.
  }
}

function isAction(value: unknown): value is SleepOutboxAction {
  const item = value as Partial<SleepOutboxAction> | null;
  return !!item && typeof item.id === 'string' && typeof item.at === 'string' &&
    (item.type === 'start' || item.type === 'stop' || item.type === 'pause' || item.type === 'resume' ||
      (item.type === 'delete' && typeof item.sessionId === 'string'));
}
