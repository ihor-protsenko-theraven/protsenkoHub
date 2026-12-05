const SHOPPING_CONFIG = {
  historyDays: 21,
  dayMs: 86_400_000,
} as const;

export function isWithinHistory(dateString: string | undefined, now: number = Date.now()): boolean {
  if (!dateString) return true;
  const timestamp = new Date(dateString).getTime();
  if (Number.isNaN(timestamp)) return true;
  return now - timestamp <= SHOPPING_CONFIG.historyDays * SHOPPING_CONFIG.dayMs;
}

/** Одиниці, які розпізнає швидке додавання: як люди пишуть → як зберігаємо. */
export const SHOPPING_QUICK_UNITS: Readonly<Record<string, string>> = {
  'шт': 'шт',
  'л': 'л',
  'мл': 'мл',
  'кг': 'кг',
  'г': 'г',
  'гр': 'г',
  'уп': 'уп',
  'упак': 'уп',
  'пач': 'пач',
  'пачка': 'пач',
  'пачки': 'пач',
  'пачок': 'пач',
};

/** Більша кількість у швидкому рядку — скоріше частина назви (наприклад, «Сік 1000»). */
export const SHOPPING_QUICK_MAX_QTY = 100;

export const SHOPPING_STORE_MODE = {
  /** Назва «списку» для покупок, що не належать жодному списку. */
  singlesId: 'singles',
  singlesName: 'Окремі',
} as const;
