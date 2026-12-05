import { SHOPPING_STORE_MODE } from './shopping.config';
import type { ShoppingItem, ShoppingList, StoreList } from './shopping.model';

/**
 * Списки для магазину: лише ті, де ще є що купити; некуплене зверху, куплене внизу.
 * Покупки поза списками збираються в «Окремі».
 */
export function buildStoreLists(lists: readonly ShoppingList[], items: readonly ShoppingItem[]): StoreList[] {
  const named = new Set(lists.map((list) => list.id));
  const order = (group: readonly ShoppingItem[]) =>
    [...group].sort((a, b) => Number(a.isChecked) - Number(b.isChecked) || a.name.localeCompare(b.name, 'uk'));
  const result: StoreList[] = lists.map((list) => {
    const group = items.filter((item) => item.listId === list.id);
    return { id: list.id, name: list.name, items: order(group), open: group.filter((item) => !item.isChecked).length };
  });
  const singles = items.filter((item) => !named.has(item.listId));
  result.unshift({
    id: SHOPPING_STORE_MODE.singlesId,
    name: SHOPPING_STORE_MODE.singlesName,
    items: order(singles),
    open: singles.filter((item) => !item.isChecked).length,
  });
  return result.filter((list) => list.open > 0);
}
