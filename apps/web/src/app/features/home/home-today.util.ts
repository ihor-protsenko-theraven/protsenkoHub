import { HOME_TODAY_LIMIT } from './home.config';
import type { HomeSnapshot, TodayItem, TodayTimeline } from './home.model';

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

/** Календарний день у часовому поясі родини: «2026-12-05». */
function calendarDay(date: Date, timeZone: string): string {
  let formatter = dayFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dayFormatters.set(timeZone, formatter);
  }
  return formatter.format(date);
}

/**
 * Одна стрічка на сьогодні за часом: наступний сон або очікуване пробудження, події дня
 * й відкриті задачі з терміном до кінця дня (прострочені теж — вони найважливіші).
 */
export function buildTodayTimeline(
  snapshot: Pick<HomeSnapshot, 'events' | 'tasks' | 'sleep'>,
  now: Date,
): TodayTimeline {
  const timeZone = snapshot.sleep.timeZone;
  const today = calendarDay(now, timeZone);
  const items: TodayItem[] = [];

  const sleep = snapshot.sleep;
  const sleepAt = sleep.active ? sleep.expectedWakeAt : sleep.nextSleepAt;
  if (sleepAt) {
    const at = new Date(sleepAt);
    if (calendarDay(at, timeZone) === today) {
      items.push({
        id: 'sleep',
        kind: 'sleep',
        at,
        title: sleep.active ? 'Очікуване пробудження' : 'Наступний сон',
        link: '/app/sleep',
        overdue: false,
      });
    }
  }

  for (const event of snapshot.events) {
    const at = new Date(event.startsAt);
    if (event.status !== 'OPEN' || new Date(event.endsAt) < now || calendarDay(at, timeZone) !== today) continue;
    items.push({ id: event.id, kind: 'event', at, title: event.title, link: '/app/calendar', overdue: false });
  }

  for (const task of snapshot.tasks) {
    if (task.status === 'DONE' || !task.dueAt) continue;
    const at = new Date(task.dueAt);
    if (at > now && calendarDay(at, timeZone) !== today) continue;
    items.push({ id: task.id, kind: 'task', at, title: task.title, link: '/app/children', overdue: at < now });
  }

  items.sort((a, b) => a.at.getTime() - b.at.getTime());

  const upcoming = snapshot.events
    .filter((event) => event.status === 'OPEN' && new Date(event.startsAt) > now && calendarDay(new Date(event.startsAt), timeZone) !== today)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const nextEvent: TodayItem | null = upcoming
    ? { id: upcoming.id, kind: 'event', at: new Date(upcoming.startsAt), title: upcoming.title, link: '/app/calendar', overdue: false }
    : null;

  return { items: items.slice(0, HOME_TODAY_LIMIT), nextEvent };
}
