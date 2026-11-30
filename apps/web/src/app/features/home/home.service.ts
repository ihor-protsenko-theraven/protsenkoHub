import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { tap } from 'rxjs';
import { API_BASE_URL } from '../../core/configs/api.config';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import type { FeedingRecord } from '../feeding/feeding.model';
import type { ShoppingItem } from '../shopping/shopping.model';
import type { SleepKind, SleepSession } from '../sleep/sleep.model';
import { HomeShoppingItem, HomeSnapshot } from './home.model';

@Injectable()
export class HomeService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly hasProfile = computed(() => !!this.auth.user());

  readonly snapshot = httpResource<HomeSnapshot>(() => this.hasProfile() ? ({
    url: `${API_BASE_URL}/home`,
    withCredentials: true,
    params: { preview: '1' },
  }) : undefined);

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
