import { buildTodayTimeline } from './home-today.util';
import type { HomeSnapshot } from './home.model';

const now = new Date('2026-12-05T10:00:00.000Z'); // 12:00 у Києві
const sleep = (over: object = {}) => ({
  timeZone: 'Europe/Kyiv', active: null, nextSleepAt: '2026-12-05T11:30:00.000Z', expectedWakeAt: null, ...over,
}) as unknown as HomeSnapshot['sleep'];
const event = (id: string, startsAt: string, over: object = {}) =>
  ({ id, title: id, status: 'OPEN', startsAt, endsAt: new Date(Date.parse(startsAt) + 3_600_000).toISOString(), ...over }) as HomeSnapshot['events'][number];
const task = (id: string, dueAt: string | null, over: object = {}) =>
  ({ id, title: id, status: 'TODO', priority: 1, dueAt, ...over }) as HomeSnapshot['tasks'][number];

describe('buildTodayTimeline', () => {
  it('merges the next sleep, today\'s events and due tasks in time order', () => {
    const result = buildTodayTimeline({
      sleep: sleep(),
      events: [event('Лікар', '2026-12-05T14:00:00.000Z'), event('Завтра', '2026-12-06T08:00:00.000Z')],
      tasks: [task('Прострочена', '2026-12-04T09:00:00.000Z'), task('Сьогодні', '2026-12-05T16:00:00.000Z'), task('Без терміну', null)],
    }, now);
    expect(result.items.map((item) => [item.kind, item.title, item.overdue])).toEqual([
      ['task', 'Прострочена', true],
      ['sleep', 'Наступний сон', false],
      ['event', 'Лікар', false],
      ['task', 'Сьогодні', false],
    ]);
    expect(result.nextEvent?.title).toBe('Завтра');
  });

  it('shows the expected wake-up while the baby sleeps', () => {
    const result = buildTodayTimeline({
      sleep: sleep({ active: { id: 's' }, expectedWakeAt: '2026-12-05T11:00:00.000Z' }), events: [], tasks: [],
    }, now);
    expect(result.items[0].title).toBe('Очікуване пробудження');
  });

  it('uses the family time zone for "today"', () => {
    // 23:30 UTC 5 грудня — це вже 6 грудня в Києві.
    const result = buildTodayTimeline({
      sleep: sleep({ nextSleepAt: null }), events: [event('Пізно', '2026-12-05T22:30:00.000Z')], tasks: [],
    }, now);
    expect(result.items).toEqual([]);
    expect(result.nextEvent?.title).toBe('Пізно');
  });
});
