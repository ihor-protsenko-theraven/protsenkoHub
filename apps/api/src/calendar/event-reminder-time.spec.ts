import { dueEventReminders, nextEventReminderAt } from './event-reminder-time';

const event = (startsAt: string) => ({ id: 'e1', householdId: 'h1', title: 'Педіатр', startsAt: new Date(startsAt) });

describe('event reminder timing', () => {
  it('fires a day and an hour before the start, within the send window only', () => {
    const doctor = event('2026-12-10T09:00:00.000Z');
    expect(dueEventReminders([doctor], new Date('2026-12-09T08:59:00.000Z'))).toEqual([]);
    expect(dueEventReminders([doctor], new Date('2026-12-09T09:05:00.000Z'))).toEqual([{ event: doctor, leadMinutes: 1440 }]);
    expect(dueEventReminders([doctor], new Date('2026-12-09T09:20:00.000Z'))).toEqual([]);
    expect(dueEventReminders([doctor], new Date('2026-12-10T08:00:30.000Z'))).toEqual([{ event: doctor, leadMinutes: 60 }]);
    expect(dueEventReminders([doctor], new Date('2026-12-10T09:00:30.000Z'))).toEqual([]);
  });

  it('schedules the worker for the nearest future reminder', () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    const soon = event('2026-12-09T15:00:00.000Z');
    const later = { ...event('2026-12-12T10:00:00.000Z'), id: 'e2' };
    expect(nextEventReminderAt([later, soon], now)?.toISOString()).toBe('2026-12-09T14:00:00.000Z');
    expect(nextEventReminderAt([], now)).toBeNull();
  });
});
