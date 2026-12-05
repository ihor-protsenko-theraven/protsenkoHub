import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { APP_LOCALE } from '../../core/configs/locale.config';
import { AuthService } from '../../core/services/auth.service';
import { Loader } from '../../shared/loader.component';
import { SleepOutboxService } from '../sleep/sleep-outbox.service';
import { applySleepOutbox } from '../sleep/sleep-outbox.util';
import { buildTodayTimeline } from './home-today.util';
import { HomeService } from './home.service';

/** «Що далі сьогодні»: одна стрічка за часом замість окремих карток подій і задач. */
@Component({
  selector: 'app-home-today',
  imports: [RouterLink, Loader],
  templateUrl: './home-today.component.html',
  styleUrl: './home-today.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeToday {
  private readonly home = inject(HomeService);
  private readonly outbox = inject(SleepOutboxService);
  private readonly auth = inject(AuthService);
  readonly now = input.required<Date>();
  readonly snapshot = this.home.snapshot;
  readonly timeline = computed(() => {
    if (!this.snapshot.hasValue()) return null;
    const value = this.snapshot.value();
    const sleep = applySleepOutbox(value.sleep, this.outbox.actions(), this.auth.user()?.displayName ?? null);
    return buildTodayTimeline({ ...value, sleep }, this.now());
  });
  /** Час рядків у часовому поясі родини, як і решта застосунку. */
  private readonly formatters = computed(() => {
    const timeZone = this.snapshot.hasValue() ? this.snapshot.value().sleep.timeZone : undefined;
    return {
      clock: new Intl.DateTimeFormat(APP_LOCALE, { timeZone, hour: '2-digit', minute: '2-digit' }),
      day: new Intl.DateTimeFormat(APP_LOCALE, { timeZone, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }),
    };
  });

  clock(date: Date): string {
    return this.formatters().clock.format(date);
  }

  dayTime(date: Date): string {
    return this.formatters().day.format(date);
  }
}
