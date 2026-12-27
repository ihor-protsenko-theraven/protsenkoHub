import { APP_LOCALE } from '../../core/configs/locale.config';

/**
 * Коротко показує час події: «2 грудня, 18:00–19:00». Рік лише якщо він не поточний,
 * дату кінця лише якщо подія переходить на інший день.
 */
export function formatEventRange(startsAt: string, endsAt: string, now = new Date()): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const withYear = start.getFullYear() !== now.getFullYear() || end.getFullYear() !== now.getFullYear();
  const day = new Intl.DateTimeFormat(APP_LOCALE, { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) });
  const time = new Intl.DateTimeFormat(APP_LOCALE, { hour: '2-digit', minute: '2-digit' });
  const sameDay = start.toDateString() === end.toDateString();
  return sameDay
    ? `${day.format(start)}, ${time.format(start)}–${time.format(end)}`
    : `${day.format(start)}, ${time.format(start)} – ${day.format(end)}, ${time.format(end)}`;
}
