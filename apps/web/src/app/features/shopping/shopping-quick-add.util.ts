import { SHOPPING_QUICK_MAX_QTY, SHOPPING_QUICK_UNITS } from './shopping.config';
import type { QuickShoppingItem } from './shopping.model';

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`([a-zа-яіїєґ]+)?\.?`;
const TRAILING = new RegExp(String.raw`^(.+?)[\s,]+${NUMBER}\s*${UNIT}$`, 'iu');
const LEADING = new RegExp(String.raw`^${NUMBER}\s*${UNIT}\s+(.+)$`, 'iu');

/**
 * Розбирає рядок швидкого додавання: «молоко 2л», «яйця 10», «0,5 кг сиру».
 * Якщо кількість не впізнана, увесь рядок — назва, кількість 1.
 */
export function parseQuickShoppingItem(input: string): QuickShoppingItem {
  const text = input.trim().replace(/\s+/g, ' ');
  const trailing = TRAILING.exec(text);
  if (trailing) {
    const parsed = build(trailing[1], trailing[2], trailing[3]);
    if (parsed) return parsed;
  }
  const leading = LEADING.exec(text);
  if (leading) {
    const parsed = build(leading[3], leading[1], leading[2]);
    if (parsed) return parsed;
  }
  return { name: text, qty: 1, unit: null };
}

function build(name: string, rawQty: string, rawUnit: string | undefined): QuickShoppingItem | null {
  const qty = Number(rawQty.replace(',', '.'));
  if (!Number.isFinite(qty) || qty <= 0 || qty > SHOPPING_QUICK_MAX_QTY) return null;
  let unit: string | null = null;
  if (rawUnit) {
    unit = SHOPPING_QUICK_UNITS[rawUnit.toLocaleLowerCase('uk')] ?? null;
    // Незнайоме слово після числа — частина назви, а не одиниця.
    if (!unit) return null;
  }
  const cleanName = name.trim();
  return cleanName ? { name: cleanName, qty, unit } : null;
}
