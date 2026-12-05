import { buildStoreLists } from './shopping-store-mode.util';
import type { ShoppingItem } from './shopping.model';

const item = (id: string, listId: string, isChecked = false): ShoppingItem =>
  ({ id, listId, name: id, qty: 1, unit: null, category: null, isChecked, version: 1 }) as ShoppingItem;

describe('buildStoreLists', () => {
  it('keeps only lists with something left to buy, open items first', () => {
    const lists = [{ id: 'food', name: 'Продукти', isDefault: true }, { id: 'done', name: 'Плитка', isDefault: false }];
    const result = buildStoreLists(lists, [
      item('Молоко', 'food', true), item('Хліб', 'food'), item('Плитка', 'done', true), item('Підгузки', 'loose'),
    ]);
    expect(result.map((list) => [list.name, list.open])).toEqual([['Окремі', 1], ['Продукти', 1]]);
    expect(result[1].items.map((entry) => entry.name)).toEqual(['Хліб', 'Молоко']);
  });
});
