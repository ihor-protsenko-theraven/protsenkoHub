import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize, map, timer } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { Loader } from '../../shared/loader.component';
import type { HomeShoppingItem } from './home.model';
import { HOME_CLOCK_REFRESH_MS, HOME_SHOPPING_PREVIEW_LIMIT } from './home.config';
import { HomeService } from './home.service';
import { SleepOutboxService } from '../sleep/sleep-outbox.service';
import { applySleepOutbox } from '../sleep/sleep-outbox.util';
import { HomeFeedingCard } from './home-feeding-card.component';
import { HomeSleepCard } from './home-sleep-card.component';
import { HomeChildSetup } from './home-child-setup.component';
import { HomeToday } from './home-today.component';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, HomeChildSetup, HomeFeedingCard, HomeSleepCard, HomeToday, Loader],
  providers: [HomeService],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly auth = inject(AuthService);
  private readonly home = inject(HomeService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly outbox = inject(SleepOutboxService);
  readonly snapshot = this.home.snapshot;
  /** Активний сон з урахуванням натискань, які ще їдуть на сервер. */
  private readonly activeSleep = computed(() => this.snapshot.hasValue()
    ? applySleepOutbox(this.snapshot.value().sleep, this.outbox.actions(), this.auth.user()?.displayName ?? null).active
    : null);
  private readonly activeSleepId = computed(() => this.activeSleep()?.id ?? null);
  /**
   * Кожна нова ніч знову відкривається у спокійному режимі. Залежить лише від id сну,
   * тож оновлення даних не ховає знову те, що батьки вже розгорнули.
   */
  readonly showAll = linkedSignal<string | null, boolean>({
    source: this.activeSleepId,
    computation: (id) => id === null,
  });
  /**
   * Нічний режим: поки триває нічний сон, головна показує лише картку сну,
   * щоб о третій ночі не гортати покупки й події.
   */
  readonly nightFocus = computed(() => this.activeSleep()?.kind === 'NIGHT' && !this.showAll());
  readonly quickItemName = signal('');
  readonly shoppingBusy = signal(false);
  readonly togglingItemId = signal<string | null>(null);
  readonly now = toSignal(timer(0, HOME_CLOCK_REFRESH_MS).pipe(map(() => new Date())), { initialValue: new Date() });
  readonly firstName = computed(() => this.auth.user()?.displayName.trim().split(/\s+/)[0] || 'родино');
  readonly safeEvents = computed(() => this.snapshot.hasValue() ? this.snapshot.value().events : []);
  readonly safeTasks = computed(() => this.snapshot.hasValue() ? this.snapshot.value().tasks : []);
  readonly safeShopping = computed(() => this.snapshot.hasValue() ? this.snapshot.value().shoppingItems : []);
  readonly upcoming = computed(() => this.safeEvents()
    .filter((event) => event.status === 'OPEN' && new Date(event.endsAt).getTime() >= this.now().getTime())
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()));
  readonly openTasks = computed(() => this.safeTasks()
    .filter((task) => task.status !== 'DONE')
    .sort((a, b) =>
      (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity) ||
      b.priority - a.priority));
  readonly openShopping = computed(() => this.safeShopping().filter((item) => !item.isChecked));
  readonly totals = computed(() => this.snapshot.hasValue() ? this.snapshot.value() : undefined);
  readonly openShoppingCount = computed(() => this.totals()?.shoppingOpenCount ?? this.openShopping().length);
  readonly checkedShoppingCount = computed(() =>
    this.totals()?.shoppingCheckedCount ?? this.safeShopping().filter((item) => item.isChecked).length);
  readonly visibleShopping = computed(() => this.openShopping().slice(0, HOME_SHOPPING_PREVIEW_LIMIT));
  readonly remainingShoppingCount = computed(() => Math.max(0, this.openShoppingCount() - HOME_SHOPPING_PREVIEW_LIMIT));
  readonly eventCount = computed(() => {
    const offscreen = (this.totals()?.eventCount ?? this.safeEvents().length) - this.safeEvents().length;
    return this.countLabel(this.snapshot.isLoading(), !!this.snapshot.error(), this.upcoming().length + offscreen);
  });
  readonly taskCount = computed(() => this.countLabel(this.snapshot.isLoading(), !!this.snapshot.error(),
    this.totals()?.taskCount ?? this.openTasks().length));
  readonly shoppingCount = computed(() => this.countLabel(this.snapshot.isLoading(), !!this.snapshot.error(), this.openShoppingCount()));

  setQuickItemName(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.quickItemName.set(target.value);
    }
  }

  addQuickShoppingItem(event: Event): void {
    event.preventDefault();
    const name = this.quickItemName().trim();
    if (!name || this.shoppingBusy()) return;
    this.shoppingBusy.set(true);
    this.home
      .addShoppingItem(name)
      .pipe(
        finalize(() => this.shoppingBusy.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.quickItemName.set(''),
        error: () => undefined,
      });
  }

  checkShoppingItem(item: HomeShoppingItem): void {
    if (this.togglingItemId()) return;
    this.togglingItemId.set(item.id);
    this.home
      .toggleShoppingItem(item)
      .pipe(
        finalize(() => this.togglingItemId.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ error: () => undefined });
  }

  private countLabel(loading: boolean, error: boolean, count: number): string {
    if (loading) return '…';
    if (error) return '—';
    return String(count);
  }
}
