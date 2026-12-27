import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { skip } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { Loader } from '../../shared/loader.component';
import { formatMinutes } from '../sleep/sleep-clock';
import type { SleepKind, SleepSession } from '../sleep/sleep.model';
import { SleepTimePipe } from '../sleep/sleep-time.pipe';
import { HomeService } from './home.service';
import { SLEEP_OUTBOX } from '../sleep/sleep-outbox.config';
import { SleepOutboxService } from '../sleep/sleep-outbox.service';
import { applySleepOutbox } from '../sleep/sleep-outbox.util';
import { SLEEP_ACTIONS, SLEEP_PAUSE_COPY } from '../sleep/sleep.config';

@Component({
  selector: 'app-home-sleep-card',
  imports: [RouterLink, SleepTimePipe, Loader],
  templateUrl: './home-sleep-card.component.html',
  styleUrl: './home-sleep-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSleepCard {
  private readonly home = inject(HomeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly outbox = inject(SleepOutboxService);
  private readonly auth = inject(AuthService);

  readonly snapshot = this.home.snapshot;
  /** Сон із головної з натисканнями, які ще не дійшли до сервера. */
  readonly sleep = computed(() => this.snapshot.hasValue()
    ? applySleepOutbox(this.snapshot.value().sleep, this.outbox.actions(), this.auth.user()?.displayName ?? null)
    : null);
  readonly syncPending = computed(() => this.outbox.pending().length > 0);
  readonly pendingCopy = SLEEP_OUTBOX.copy.pending;
  readonly sleepDuration = formatMinutes;
  readonly actions = SLEEP_ACTIONS;
  readonly pauseCopy = SLEEP_PAUSE_COPY;
  private readonly clockOffset = computed(() => {
    const serverNow = this.snapshot.hasValue() ? this.snapshot.value().sleep.serverNow : null;
    return serverNow ? Date.parse(serverNow) - Date.now() : 0;
  });

  constructor() {
    toObservable(this.outbox.synced).pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.snapshot.reload());
  }

  isPaused(active: SleepSession | null): boolean {
    return !!active?.pauses.some((pause) => pause.endedAt === null);
  }

  alternateKind(suggested: SleepKind): SleepKind {
    return suggested === 'NIGHT' ? 'NAP' : 'NIGHT';
  }

  start(kind: SleepKind): void {
    if (this.sleep()?.active) return;
    this.outbox.record('start', { kind, clockOffsetMs: this.clockOffset() });
  }

  togglePause(active: SleepSession): void {
    this.outbox.record(this.isPaused(active) ? 'resume' : 'pause', { clockOffsetMs: this.clockOffset() });
  }

  stop(): void {
    if (!this.sleep()?.active) return;
    this.outbox.record('stop', { clockOffsetMs: this.clockOffset() });
  }
}
