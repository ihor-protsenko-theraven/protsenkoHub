import {NgTemplateOutlet} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { filter, take } from 'rxjs';
import {form, FormField, required} from '@angular/forms/signals';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {Capacitor} from '@capacitor/core';
import {APP_LOCALE} from '../../core/configs/locale.config';
import {HistoryPanel} from '../../shared/history-panel.component';
import {Loader} from '../../shared/loader.component';
import {toLocalDateTime} from '../../shared/date-time.util';
import {asleepMs, formatMinutes} from './sleep-clock';
import {SLEEP_ACTIONS, SLEEP_PAUSE_COPY, SLEEP_QUICK_OFFSETS_MIN, SLEEP_UI} from './sleep.config';
import {isCurrentDaySession} from './sleep-day';
import {readSleepError} from './sleep-error.util';
import {nightWakingsSummary, sleepKindLabel} from './sleep-kind.util';
import {AutofocusDirective} from '../../shared/autofocus.directive';
import {SavedPauseForm, SleepForm, SleepKind, SleepOverview, SleepPause, SleepPayload, SleepSession, WeekDay,} from './sleep.model';
import {normalizeSleepOverview} from './sleep-overview.util';
import {SleepService} from './sleep.service';
import {ToastService} from '../../core/toast/toast.service';
import {PendingRemoval} from '../../shared/pending-removal';
import {SleepOutboxService} from './sleep-outbox.service';
import {applySleepOutbox} from './sleep-outbox.util';
import {SLEEP_OUTBOX} from './sleep-outbox.config';
import {AuthService} from '../../core/services/auth.service';
import {SleepReminderService} from './sleep-reminder.service';
import {SleepStatus} from './sleep-status.component';
import {SleepTickerService} from './sleep-ticker.service';
import {SleepTimer} from './sleep-timer.component';
import {SleepTimePipe} from './sleep-time.pipe';

const emptyForm = (): SleepForm => ({kind: 'NAP', startedAt: '', endedAt: '', notes: ''});
const dayCount = new Intl.NumberFormat(APP_LOCALE, {style: 'unit', unit: 'day', unitDisplay: 'long'});
const todayFormatters = new Map<string, Intl.DateTimeFormat>();

function todayFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = todayFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(APP_LOCALE, {
      timeZone,
      day: 'numeric',
      month: 'long',
    });
    todayFormatters.set(timeZone, formatter);
  }
  return formatter;
}

@Component({
  selector: 'app-sleep-page',
  imports: [AutofocusDirective, FormField, HistoryPanel, Loader, NgTemplateOutlet, RouterLink, SleepStatus, SleepTimePipe, SleepTimer],
  providers: [SleepService, SleepReminderService, SleepTickerService],
  templateUrl: './sleep.page.html',
  styleUrl: './sleep.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SleepPage {
  readonly nativePlatform = Capacitor.isNativePlatform();
  readonly data = inject(SleepService);
  readonly reminders = inject(SleepReminderService);
  private readonly ticker = inject(SleepTickerService);
  private readonly destroyRef = inject(DestroyRef);
  readonly kindLabel = sleepKindLabel;
  readonly minutes = formatMinutes;
  readonly outbox = inject(SleepOutboxService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly server = linkedSignal<SleepOverview | null, SleepOverview | null>({
    source: () => this.data.overview.hasValue() ? this.data.overview.value() : null,
    computation: (overview, previous) => overview
      ? normalizeSleepOverview(overview)
      : previous?.value ?? null,
  });
  /** Огляд сервера з натисканнями, які ще їдуть на сервер: екран не чекає, поки той прокинеться. */
  private readonly toasts = inject(ToastService);
  /** Записи сну, видалення яких ще можна скасувати, з екрана вже прибрані. */
  readonly removal = new PendingRemoval();
  readonly snapshot = computed(() => {
    const server = this.server();
    if (!server) return null;
    const overview = applySleepOutbox(server, this.outbox.actions(), this.auth.user()?.displayName ?? null);
    return { ...overview, sessions: this.removal.visible(overview.sessions) };
  });
  /** Поки черга не порожня, активний сон може бути лише локальним: правки за id чекають сервер. */
  readonly syncPending = computed(() => this.outbox.pending().length > 0);
  readonly pendingCopy = SLEEP_OUTBOX.copy.pending;
  readonly clockOffset = computed(() => {
    const serverNow = this.server()?.serverNow;
    return serverNow ? new Date(serverNow).getTime() - Date.now() : 0;
  });
  /** Тип сну, який підказує план за часом доби: він стоїть на головній кнопці старту. */
  readonly suggestedKind = computed<SleepKind>(() => this.snapshot()?.suggestedKind ?? 'NAP');
  readonly otherKind = computed<SleepKind>(() => (this.suggestedKind() === 'NIGHT' ? 'NAP' : 'NIGHT'));
  readonly actions = SLEEP_ACTIONS;
  readonly nightSummary = nightWakingsSummary;
  /** Слова для перерви: удень «Пауза», уночі «Прокинулась уночі». */
  readonly pauseCopy = computed(() => SLEEP_PAUSE_COPY[this.snapshot()?.active?.kind ?? 'NAP']);
  readonly backdate = signal('');
  readonly wakeAt = signal('');
  readonly formOpen = signal(false);
  /** Відкрите підтвердження видалення сну, що триває. */
  readonly confirmRemoveId = signal<string | null>(null);
  /** Видалити можна лише сон, який уже є на сервері: у щойно початого ще немає справжнього id. */
  readonly canRemoveActive = computed(() => {
    const active = this.snapshot()?.active;
    return !this.syncPending() && !!active && active.id === this.server()?.active?.id;
  });
  readonly adjust = signal<'start' | 'pause' | null>(null);
  readonly adjustTime = signal('');
  readonly pauseEndTime = signal('');
  readonly editingPauseId = signal<string | null>(null);
  readonly pauseClosed = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  /**
   * Чи можуть дані сну бути старими: `syncing` — показуємо локальну копію й чекаємо сервер,
   * `offline` — сервер не відповів, тож копія лишається до наступної вдалої перевірки.
   */
  readonly staleState = computed<'fresh' | 'syncing' | 'offline'>(() => {
    // Поки є непідтверджені натискання, екран уже каже про це окремим рядком.
    if (this.snapshot() === null || this.syncPending()) return 'fresh';
    if (this.data.overview.status() === 'error' || this.data.statusCheckFailed()) return 'offline';
    return this.data.fromSnapshot() ? 'syncing' : 'fresh';
  });
  readonly notice = signal('');
  readonly model = signal<SleepForm>(emptyForm());
  readonly sleepForm = form(this.model, (path) => required(path.startedAt));
  readonly savedPauseSessionId = signal<string | null>(null);
  readonly savedPauseId = signal<string | null>(null);
  readonly savedPauseModel = signal<SavedPauseForm>({startedAt: '', endedAt: ''});
  readonly savedPauseForm = form(this.savedPauseModel, (path) => {
    required(path.startedAt);
    required(path.endedAt);
  });

  readonly tracker = computed(() => {
    const sleep = this.snapshot();
    if (!sleep?.active) return null;
    const open = (sleep.active.pauses ?? []).find((pause) => pause.endedAt === null) ?? null;
    if (open) return {kind: 'paused' as const, caption: this.pauseCopy().caption, pauseStartedAt: open.startedAt};
    return {
      kind: 'asleep' as const,
      caption: sleep.active.kind === 'NIGHT' ? 'Нічний сон' : 'Денний сон',
      pauseStartedAt: null as string | null,
    };
  });

  readonly todayLabel = computed(() => {
    this.ticker.minute();
    const sleep = this.snapshot();
    if (!sleep) return '';
    return todayFormatter(sleep.timeZone).format(new Date());
  });

  readonly historyLabel = computed(() =>
    `Історія за ${dayCount.format(this.snapshot()?.historyDays ?? SLEEP_UI.historyDays)}`,
  );

  readonly sessionsByDay = computed(() => {
    this.ticker.minute();
    const sleep = this.snapshot();
    const today: SleepSession[] = [];
    const earlier: SleepSession[] = [];
    if (!sleep) return {today, earlier};
    for (const session of sleep.sessions) {
      if (isCurrentDaySession(session, sleep.timeZone)) today.push(session);
      else earlier.push(session);
    }
    return {today, earlier};
  });

  readonly latestSavedSession = computed(() => {
    const sleep = this.snapshot();
    if (!sleep || sleep.active) return null;
    const latest = sleep.sessions[0];
    return latest?.endedAt ? latest : null;
  });

  /**
   * Варіанти «N хв тому», що не налазять на інші записи: старт — не раніше кінця попереднього сну,
   * пробудження — не раніше початку цього сну чи його останньої перерви.
   */
  readonly quickTimes = computed(() => {
    this.ticker.minute();
    const sleep = this.snapshot();
    if (!sleep) return [];
    const lastPause = sleep.active?.pauses.at(-1);
    const boundary = sleep.active
      ? (lastPause?.endedAt ?? lastPause?.startedAt ?? sleep.active.startedAt)
      : sleep.sessions.find((session) => session.endedAt)?.endedAt ?? null;
    const now = Date.now() + this.clockOffset();
    const after = boundary ? new Date(boundary).getTime() : -Infinity;
    return SLEEP_QUICK_OFFSETS_MIN.filter((minutes) => now - minutes * SLEEP_UI.minuteMs > after);
  });

  readonly continuableSession = computed(() => {
    const latest = this.latestSavedSession();
    if (!latest?.endedAt) return null;
    const now = Date.now() + this.clockOffset();
    return now > new Date(latest.endedAt).getTime() &&
      now - new Date(latest.startedAt).getTime() <= SLEEP_UI.maxSleepMs
      ? latest : null;
  });

  constructor() {
    this.runShortcut();
    let lastRefreshAt = Date.now();
    const reloadOverview = (force = false) => {
      const now = Date.now();
      if (!force && now - lastRefreshAt < SLEEP_UI.visibilityMinGapMs) return;
      lastRefreshAt = now;
      this.data.refreshIfChanged();
    };
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        reloadOverview(true);
      }
    }, SLEEP_UI.pollMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        reloadOverview();
      }
    };
    // Повернення в застосунок, відновлення з bfcache і поява мережі одразу звіряють сон із сервером.
    const freshnessEvents: readonly [EventTarget, string][] = [
      [document, 'visibilitychange'],
      [window, 'focus'],
      [window, 'pageshow'],
      [window, 'online'],
    ];
    for (const [target, type] of freshnessEvents) target.addEventListener(type, onVisible);
    this.destroyRef.onDestroy(() => {
      window.clearInterval(poll);
      for (const [target, type] of freshnessEvents) target.removeEventListener(type, onVisible);
    });
  }

  /**
   * Швидка дія з іконки застосунку («Почати сон» / «Прокинулась»). Чекаємо перший огляд,
   * навіть збережений, щоб не почати сон поверх уже активного і не завершити неіснуючий.
   */
  private runShortcut(): void {
    const route = this.route;
    const action = route.snapshot.queryParamMap.get(SLEEP_UI.shortcutParam);
    if (action !== 'start' && action !== 'stop') return;
    toObservable(this.snapshot).pipe(
      filter((overview) => overview !== null),
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (action === 'start') this.start();
      else this.stop();
      void this.router.navigate([], { relativeTo: route, queryParams: {}, replaceUrl: true });
    });
  }

  barHeight(day: WeekDay): number {
    const week = this.snapshot()?.week ?? [];
    const scale = day.targetMin > 0
      ? day.targetMin
      : Math.max(0, ...week.map((item) => item.sleepMin));
    if (scale <= 0 || day.sleepMin <= 0) return 0;
    return Math.min(100, (day.sleepMin / scale) * 100);
  }

  historyDuration(session: SleepSession): string {
    const durationMs = asleepMs(
      session.startedAt,
      session.endedAt,
      session.pauses,
      Date.now(),
      this.clockOffset(),
    );
    return formatMinutes(Math.floor(durationMs / SLEEP_UI.minuteMs));
  }

  /** Старт сну; `minutesAgo` — дитина заснула кілька хвилин тому, а не щойно. */
  start(kind: SleepKind = this.suggestedKind(), minutesAgo?: number): void {
    const raw = this.backdate();
    const startedAt = minutesAgo ? this.minutesAgo(minutesAgo) : raw ? new Date(raw) : null;
    if (startedAt && !Number.isFinite(startedAt.getTime())) {
      this.error.set('Час початку некоректний.');
      return;
    }
    if (this.snapshot()?.active) return;
    this.outbox.record('start', { kind, at: startedAt ?? undefined, clockOffsetMs: this.clockOffset() });
    this.backdate.set('');
    this.error.set('');
    this.notice.set('Сон розпочато.');
  }

  stop(endedAtRaw?: string, minutesAgo?: number): void {
    const endedAt = minutesAgo ? this.minutesAgo(minutesAgo) : endedAtRaw ? new Date(endedAtRaw) : null;
    if (endedAt && !Number.isFinite(endedAt.getTime())) {
      this.error.set('Час пробудження некоректний.');
      return;
    }
    const active = this.snapshot()?.active;
    if (!active) return;
    if (endedAt && endedAt.getTime() <= new Date(active.startedAt).getTime()) {
      this.error.set('Сон почався пізніше. Виберіть менше хвилин або вкажіть час вручну.');
      return;
    }
    const end = endedAt?.getTime() ?? Date.now() + this.clockOffset();
    if (end - new Date(active.startedAt).getTime() > SLEEP_UI.maxSleepMs) {
      this.error.set('Один сон не довший за 16 годин. Вкажіть, коли дитина прокинулась, або видаліть запис.');
      return;
    }
    this.outbox.record('stop', { at: endedAt ?? undefined, clockOffsetMs: this.clockOffset() });
    this.wakeAt.set('');
    this.error.set('');
    this.notice.set('Сон завершено.');
  }

  pause(): void {
    if (this.tracker()?.kind === 'paused' || !this.snapshot()?.active) return;
    this.outbox.record('pause', { clockOffsetMs: this.clockOffset() });
    this.error.set('');
    this.notice.set(this.pauseCopy().pausedNotice);
  }

  resume(): void {
    if (this.tracker()?.kind !== 'paused') return;
    this.outbox.record('resume', { clockOffsetMs: this.clockOffset() });
    this.adjust.set(null);
    this.error.set('');
    this.notice.set(this.pauseCopy().resumedNotice);
  }

  private minutesAgo(minutes: number): Date {
    return new Date(Date.now() - minutes * SLEEP_UI.minuteMs);
  }

  continueSaved(): void {
    const last = this.continuableSession();
    if (!last) return;
    this.busy.set(true);
    this.data.continueSaved(last.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.error.set('');
        this.notice.set('Останній сон продовжено. Проміжок після завершення збережено як паузу.');
      },
      error: (error: unknown) => this.fail(error, 'Не вдалося продовжити останній сон.'),
    });
  }

  openStartAdjust(): void {
    const active = this.snapshot()?.active;
    if (!active) return;
    this.adjust.set('start');
    this.adjustTime.set(toLocalDateTime(active.startedAt));
    this.error.set('');
  }

  openPauseAdjust(pause: SleepPause): void {
    this.editingPauseId.set(pause.id);
    this.pauseClosed.set(pause.endedAt !== null);
    this.adjust.set('pause');
    this.adjustTime.set(toLocalDateTime(pause.startedAt));
    this.pauseEndTime.set(pause.endedAt ? toLocalDateTime(pause.endedAt) : '');
    this.error.set('');
  }

  closeAdjust(): void {
    this.adjust.set(null);
    this.editingPauseId.set(null);
  }

  saveAdjust(): void {
    const active = this.snapshot()?.active;
    const when = new Date(this.adjustTime());
    if (!active || !Number.isFinite(when.getTime())) {
      this.error.set('Час некоректний.');
      return;
    }
    this.busy.set(true);
    if (this.adjust() === 'start') {
      this.data.update(active.id, {startedAt: when.toISOString()}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => this.adjusted('Початок сну оновлено.'),
        error: (error: unknown) => this.fail(error, 'Не вдалося змінити початок.'),
      });
      return;
    }
    const pauseId = this.editingPauseId();
    const original = active.pauses.find((pause) => pause.id === pauseId);
    if (!pauseId || !original) {
      this.busy.set(false);
      return;
    }
    const endRaw = this.pauseEndTime();
    const ended = endRaw ? new Date(endRaw) : null;
    if (original.endedAt && (!ended || !Number.isFinite(ended.getTime()))) {
      this.busy.set(false);
      this.error.set('Вкажіть кінець паузи.');
      return;
    }
    this.data.updatePause(pauseId, {
      startedAt: when.toISOString(),
      endedAt: original.endedAt ? ended?.toISOString() : undefined,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.adjusted('Паузу оновлено.'),
      error: (error: unknown) => this.fail(error, 'Не вдалося змінити паузу.'),
    });
  }

  private adjusted(message: string): void {
    this.busy.set(false);
    this.adjust.set(null);
    this.editingPauseId.set(null);
    this.error.set('');
    this.notice.set(message);
  }

  openCreate(): void {
    const now = new Date();
    const start = new Date(now.getTime() - SLEEP_UI.defaultEditLookbackMs);
    this.editingId.set(null);
    this.model.set({
      kind: this.suggestedKind(),
      startedAt: toLocalDateTime(start.toISOString()),
      endedAt: toLocalDateTime(now.toISOString()),
      notes: '',
    });
    this.error.set('');
    this.formOpen.set(true);
  }

  edit(session: SleepSession): void {
    this.editingId.set(session.id);
    this.model.set({
      kind: session.kind,
      startedAt: toLocalDateTime(session.startedAt),
      endedAt: session.endedAt ? toLocalDateTime(session.endedAt) : '',
      notes: session.notes ?? '',
    });
    this.error.set('');
    this.formOpen.set(true);
  }

  openSavedPause(session: SleepSession, pause?: SleepPause): void {
    this.savedPauseSessionId.set(session.id);
    this.savedPauseId.set(pause?.id ?? null);
    this.savedPauseModel.set({
      startedAt: pause ? toLocalDateTime(pause.startedAt) : '',
      endedAt: pause?.endedAt ? toLocalDateTime(pause.endedAt) : '',
    });
    this.error.set('');
  }

  closeSavedPause(): void {
    this.savedPauseSessionId.set(null);
    this.savedPauseId.set(null);
    this.error.set('');
  }

  saveSavedPause(): void {
    const sessionId = this.savedPauseSessionId();
    if (!sessionId) return;
    const overview = this.snapshot();
    const session = overview?.active?.id === sessionId
      ? overview.active
      : overview?.sessions.find((item) => item.id === sessionId);
    if (!session) {
      this.error.set('Запис сну вже недоступний. Оновіть сторінку.');
      return;
    }
    const value = this.savedPauseModel();
    const startedAt = new Date(value.startedAt);
    const endedAt = new Date(value.endedAt);
    if (!value.startedAt || !value.endedAt || !Number.isFinite(startedAt.getTime()) ||
        !Number.isFinite(endedAt.getTime()) || endedAt <= startedAt) {
      this.error.set('Вкажіть коректні початок і кінець паузи.');
      return;
    }
    if (startedAt < new Date(session.startedAt) ||
        endedAt > new Date(session.endedAt ?? Date.now())) {
      this.error.set('Пауза має бути всередині сну та вже завершитися.');
      return;
    }
    const payload = {startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString()};
    const pauseId = this.savedPauseId();
    this.busy.set(true);
    const request = pauseId
      ? this.data.updatePause(pauseId, payload)
      : this.data.createSavedPause(sessionId, payload);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.notice.set(pauseId ? 'Паузу оновлено.' : 'Паузу додано.');
        this.closeSavedPause();
      },
      error: (error: unknown) => this.fail(error, 'Не вдалося зберегти паузу.'),
    });
  }

  cancel(): void {
    this.formOpen.set(false);
    this.editingId.set(null);
    this.error.set('');
  }

  save(): void {
    const value = this.model();
    const startedAt = new Date(value.startedAt);
    const endedAt = value.endedAt ? new Date(value.endedAt) : null;
    const editing = this.snapshot()?.sessions.find((session) => session.id === this.editingId()) ?? null;
    if (!Number.isFinite(startedAt.getTime()) || (endedAt && !Number.isFinite(endedAt.getTime()))) {
      this.error.set('Перевірте час початку і завершення.');
      return;
    }
    if (!endedAt && (!editing || editing.endedAt)) {
      this.error.set('Вкажіть, коли сон закінчився.');
      return;
    }
    const payload: SleepPayload = {
      kind: value.kind,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt ? endedAt.toISOString() : null,
      notes: value.notes.trim() || null,
    };
    this.busy.set(true);
    const id = this.editingId();
    const request = id ? this.data.update(id, payload) : this.data.create(payload);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.notice.set(id ? 'Запис оновлено.' : 'Сон додано.');
        this.cancel();
      },
      error: (error: unknown) => this.fail(error, 'Не вдалося зберегти сон.'),
    });
  }

  /** Видалення без «Так/Ні»: запис зникає одразу, сервер видаляє його, якщо не натиснули «Скасувати». */
  remove(id: string): void {
    this.removal.hide(id);
    this.toasts.undo(
      'Запис сну видалено.',
      () => this.data.remove(id).subscribe({
        error: () => {
          this.removal.show(id);
          this.toasts.error('Запис сну не видалено. Спробуйте ще раз.');
        },
      }),
      () => this.removal.show(id),
    );
  }

  askRemoveActive(): void {
    const active = this.snapshot()?.active;
    if (!active || !this.canRemoveActive()) return;
    this.confirmRemoveId.set(active.id);
  }

  /**
   * Видалення сну, що триває. Іде через чергу: не губиться, якщо закрити застосунок,
   * і доходить до сервера раніше за наступний старт. Тому підтвердження тут замість «Скасувати».
   */
  removeActive(): void {
    const id = this.confirmRemoveId();
    this.confirmRemoveId.set(null);
    if (!id || this.snapshot()?.active?.id !== id) return;
    this.outbox.record('delete', { sessionId: id, clockOffsetMs: this.clockOffset() });
    this.wakeAt.set('');
    this.closeAdjust();
    this.closeSavedPause();
    this.notice.set('Запис сну видалено.');
  }

  readonly napChoices = SLEEP_UI.napChoices;

  setNaps(count: number): void {
    if (this.snapshot()?.napTarget === count) return;
    this.busy.set(true);
    this.data.saveProfile({ napTarget: count }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.error.set('');
        this.notice.set(count === 3 ? 'План на 3 денні сни.' : 'План на 4 денні сни.');
      },
      error: (error: unknown) => this.fail(error, 'Не вдалося зберегти кількість снів.'),
    });
  }

  private fail(error: unknown, fallback: string): void {
    this.busy.set(false);
    this.error.set(readSleepError(error, fallback));
    this.data.overview.reload();
  }
}
