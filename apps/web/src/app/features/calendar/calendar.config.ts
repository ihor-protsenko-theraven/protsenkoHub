import type { CalendarTemplate } from './calendar.model';

/** Часті події родини з немовлям. Нагадування за день і за годину приходять для всіх подій. */
export const CALENDAR_TEMPLATES: readonly CalendarTemplate[] = [
  { label: 'Лікар', title: 'Прийом у лікаря', durationMin: 60 },
  { label: 'Щеплення', title: 'Щеплення', durationMin: 30, notes: 'Взяти картку щеплень.' },
  { label: 'Аналізи', title: 'Аналізи', durationMin: 30 },
  { label: 'Басейн', title: 'Басейн', durationMin: 45 },
  { label: 'Садочок', title: 'Садочок', durationMin: 240 },
];

export const CALENDAR_UI = {
  minuteMs: 60_000,
  hourMs: 60 * 60_000,
} as const;
