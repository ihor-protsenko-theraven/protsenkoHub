import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { tap } from 'rxjs';
import { API_BASE_URL } from '../../core/configs/api.config';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import type { FeedingRecord } from '../feeding/feeding.model';
import type { ShoppingItem } from '../shopping/shopping.model';
import { parseQuickShoppingItem } from '../shopping/shopping-quick-add.util';
import type { ChildProfilePayload } from '../family/family.model';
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

  /** Профіль дитини потрібен сну, прикорму й одягу: зберігаємо його один раз з головної. */
  saveChild(payload: ChildProfilePayload) {
    return this.api
      .put<{ id: string }>('/auth/family/child', payload)
      .pipe(tap(() => this.snapshot.reload()));
  }

  markFoodIntroduced(foodItemId: string) {
    return this.api
      .put<FeedingRecord>(`/feeding/records/${foodItemId}`, {
        status: 'INTRODUCED',
      })
      .pipe(tap(() => this.snapshot.reload()));
  }

  /** Швидке додавання розуміє кількість і одиницю: «молоко 2л», «яйця 10». */
  addShoppingItem(text: string) {
    const { name, qty, unit } = parseQuickShoppingItem(text);
    return this.api
      .post<ShoppingItem>('/shopping/items', { name, qty, ...(unit ? { unit } : {}) })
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
}
