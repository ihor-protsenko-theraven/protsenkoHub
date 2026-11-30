import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject, resource } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { tap } from 'rxjs';
import { API_BASE_URL } from '../../core/configs/api.config';
import { isNativeApp } from '../../core/configs/native-platform.config';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { readHomeStartup, writeHomeStartup } from '../../core/services/home-startup-cache';
import type { FeedingRecord } from '../feeding/feeding.model';
import type { ShoppingItem } from '../shopping/shopping.model';
import type { SleepKind, SleepSession } from '../sleep/sleep.model';
import { HomeShoppingItem, HomeSnapshot } from './home.model';
import { HOME_EVENT_PREVIEW_LIMIT, HOME_SHOPPING_PREVIEW_LIMIT, HOME_TASK_PREVIEW_LIMIT } from './home.config';

@Injectable()
export class HomeService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly snapshot = httpResource<HomeSnapshot>(() => this.auth.user() ? ({
    url: `${API_BASE_URL}/home`,
    withCredentials: true,
    params: { preview: '1' },
  }) : undefined);

  readonly cachedHome = resource({
    params: () => !isNativeApp() && !this.snapshot.hasValue() ? this.auth.user() ?? undefined : undefined,
    loader: ({ params: user }) => readHomeStartup(user),
  });

  constructor() {
    if (isNativeApp()) return;
    const resolved = computed(() =>
      this.snapshot.status() === 'resolved' && this.snapshot.hasValue() ? this.snapshot.value() : null,
    );
    toObservable(resolved).pipe(takeUntilDestroyed()).subscribe((data) => {
      const user = this.auth.user();
      if (!user || !data) return;
      const savedAt = Date.now();
      void writeHomeStartup(user, {
        savedAt,
        events: data.events.filter((event) => event.status === 'OPEN' && Date.parse(event.endsAt) >= savedAt)
          .slice(0, HOME_EVENT_PREVIEW_LIMIT).map(({ id, title, startsAt }) => ({ id, title, startsAt })),
        tasks: data.tasks.filter((task) => task.status !== 'DONE')
          .slice(0, HOME_TASK_PREVIEW_LIMIT).map(({ id, title }) => ({ id, title })),
        shopping: data.shoppingItems.filter((item) => !item.isChecked)
          .slice(0, HOME_SHOPPING_PREVIEW_LIMIT).map(({ id, name }) => ({ id, name })),
      });
    });
  }

  markFoodIntroduced(foodItemId: string) {
    return this.api
      .put<FeedingRecord>(`/feeding/records/${foodItemId}`, {
        status: 'INTRODUCED',
      })
      .pipe(tap(() => this.snapshot.reload()));
  }

  addShoppingItem(name: string) {
    return this.api
      .post<ShoppingItem>('/shopping/items', { name, qty: 1 })
      .pipe(
        tap((created) => {
          if (this.snapshot.hasValue() && this.snapshot.value().shoppingOpenCount !== undefined) {
            this.snapshot.reload();
            return;
          }
          this.snapshot.update((current) =>
            current
              ? { ...current, shoppingItems: [...current.shoppingItems, created] }
              : current,
          );
        }),
      );
  }

  toggleShoppingItem(item: HomeShoppingItem) {
    return this.api
      .patch<ShoppingItem>(`/shopping/items/${item.id}`, {
        isChecked: !item.isChecked,
        version: item.version,
      })
      .pipe(
        tap((updated) => {
          if (this.snapshot.hasValue() && this.snapshot.value().shoppingOpenCount !== undefined) {
            this.snapshot.reload();
            return;
          }
          this.snapshot.update((current) =>
            current
              ? {
                  ...current,
                  shoppingItems: current.shoppingItems.map((entry) =>
                    entry.id === updated.id ? updated : entry,
                  ),
                }
              : current,
          );
        }),
      );
  }

  startSleep(kind: SleepKind) {
    return this.api
      .post<{ session: SleepSession; resumed: boolean }>('/children/sleep/start', { kind })
      .pipe(tap(() => this.snapshot.reload()));
  }

  pauseSleep() {
    return this.api
      .post<{ session: SleepSession; alreadyPaused: boolean }>('/children/sleep/pause', {})
      .pipe(tap(() => this.snapshot.reload()));
  }

  resumeSleep() {
    return this.api
      .post<{ session: SleepSession }>('/children/sleep/resume', {})
      .pipe(tap(() => this.snapshot.reload()));
  }

  stopSleep() {
    return this.api
      .post<{ session: SleepSession }>('/children/sleep/stop', {})
      .pipe(tap(() => this.snapshot.reload()));
  }
}
