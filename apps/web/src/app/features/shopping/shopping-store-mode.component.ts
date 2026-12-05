import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, linkedSignal, output } from '@angular/core';
import { buildStoreLists } from './shopping-store-mode.util';
import type { ShoppingItem, ShoppingList } from './shopping.model';

interface WakeLockSentinelLike { release(): Promise<void>; }
interface WakeLockNavigator { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> }; }

/**
 * Режим «У магазині»: великі рядки для однієї руки, один список за раз,
 * куплене опускається вниз, а екран не гасне, поки режим відкритий.
 */
@Component({
  selector: 'app-shopping-store-mode',
  templateUrl: './shopping-store-mode.component.html',
  styleUrl: './shopping-store-mode.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingStoreMode {
  readonly lists = input<readonly ShoppingList[]>([]);
  readonly items = input<readonly ShoppingItem[]>([]);
  readonly pendingIds = input<ReadonlySet<string>>(new Set());
  readonly toggle = output<ShoppingItem>();
  readonly done = output<void>();

  readonly storeLists = computed(() => buildStoreLists(this.lists(), this.items()));
  /** Вибраний список лишається, поки в ньому є що купити; інакше — перший непорожній. */
  readonly selectedId = linkedSignal<readonly { id: string }[], string | null>({
    source: this.storeLists,
    computation: (lists, previous) =>
      previous?.value && lists.some((list) => list.id === previous.value) ? previous.value : lists[0]?.id ?? null,
  });
  readonly selected = computed(() => this.storeLists().find((list) => list.id === this.selectedId()) ?? null);

  private wakeLock: WakeLockSentinelLike | null = null;

  constructor() {
    const onVisible = () => { if (document.visibilityState === 'visible') void this.keepScreenOn(); };
    void this.keepScreenOn();
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisible);
      void this.wakeLock?.release().catch(() => undefined);
      this.wakeLock = null;
    });
  }

  /** Браузер знімає блокування, коли застосунок згорнули: просимо знову, коли повернулися. */
  private async keepScreenOn(): Promise<void> {
    const wake = (navigator as Navigator & WakeLockNavigator).wakeLock;
    if (!wake) return;
    try {
      this.wakeLock = await wake.request('screen');
    } catch {
      // Немає дозволу або енергозбереження: режим працює і без цього.
    }
  }
}
