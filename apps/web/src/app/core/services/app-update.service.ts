import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs';
import { APP_UPDATE } from '../configs/app-update.config';

/**
 * Тримає встановлений застосунок на свіжій версії. Нова версія вмикається одразу, якщо екран
 * старту ще не віддав місце сторінці, а інакше — коли застосунок повертається з фону, не посеред дії.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private updateReady = false;
  private lastCheckAt = Date.now();
  private started = false;

  start(isStarting: () => boolean): void {
    const updates = this.updates;
    if (this.started || !updates?.isEnabled) return;
    this.started = true;

    updates.unrecoverable.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload());
    updates.versionUpdates
      .pipe(filter((event) => event.type === 'VERSION_READY'), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.updateReady = true;
        if (isStarting()) void this.applyUpdate();
      });

    const onVisible = () => {
      if (this.document.visibilityState !== 'visible') return;
      if (this.updateReady) {
        void this.applyUpdate();
        return;
      }
      if (Date.now() - this.lastCheckAt < APP_UPDATE.checkIntervalMs) return;
      this.lastCheckAt = Date.now();
      void updates.checkForUpdate().catch(() => false);
    };
    this.document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() => this.document.removeEventListener('visibilitychange', onVisible));
  }

  /** Файл старої версії зник із сервера: одне перезавантаження, без циклу. */
  recoverFromChunkError(error: unknown): boolean {
    if (!isChunkError(error)) return false;
    const storage = safeSessionStorage(this.document);
    const last = Number(storage?.getItem(APP_UPDATE.reloadMarkerKey));
    if (Number.isFinite(last) && Date.now() - last < APP_UPDATE.reloadCooldownMs) return false;
    storage?.setItem(APP_UPDATE.reloadMarkerKey, String(Date.now()));
    this.reload();
    return true;
  }

  private async applyUpdate(): Promise<void> {
    this.updateReady = false;
    try {
      await this.updates?.activateUpdate();
    } finally {
      this.reload();
    }
  }

  private reload(): void {
    this.document.location.reload();
  }
}

export function isChunkError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return APP_UPDATE.chunkErrorPatterns.some((pattern) => pattern.test(message));
}

function safeSessionStorage(document: Document): Storage | null {
  try {
    return document.defaultView?.sessionStorage ?? null;
  } catch {
    return null;
  }
}
