import { signal } from '@angular/core';

/**
 * Записи, видалення яких ще можна скасувати: екран їх уже не показує,
 * а сервер видалить після тосту «Скасувати». Один екземпляр на сторінку.
 */
export class PendingRemoval {
  private readonly ids = signal<ReadonlySet<string>>(new Set());

  has(id: string): boolean {
    return this.ids().has(id);
  }

  hide(id: string): void {
    this.ids.update((current) => new Set(current).add(id));
  }

  show(id: string): void {
    this.ids.update((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }

  /** Лишає в списку лише те, що не чекає видалення. */
  visible<T extends { id: string }>(items: readonly T[]): T[] {
    const hidden = this.ids();
    return hidden.size ? items.filter((item) => !hidden.has(item.id)) : [...items];
  }
}
