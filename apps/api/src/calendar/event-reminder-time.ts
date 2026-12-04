import { EVENT_REMINDER } from './event-reminder.config';
import type { EventReminderCandidate, EventReminderMoment } from './event-reminder.model';

function dueAt(event: EventReminderCandidate, leadMinutes: number): number {
  return event.startsAt.getTime() - leadMinutes * EVENT_REMINDER.minuteMs;
}

/**
 * Нагадування, час яких щойно настав. Подію, створену менше ніж за день до початку,
 * не нагадуємо «за день» заднім числом: її денне нагадування поза вікном надсилання.
 */
export function dueEventReminders(
  events: readonly EventReminderCandidate[],
  now: Date,
): EventReminderMoment[] {
  const nowMs = now.getTime();
  return events.flatMap((event) =>
    EVENT_REMINDER.leadMinutes
      .filter((lead) => {
        const lateness = nowMs - dueAt(event, lead);
        return lateness >= 0 && lateness < EVENT_REMINDER.sendWindowMs && event.startsAt.getTime() > nowMs;
      })
      .map((leadMinutes) => ({ event, leadMinutes })),
  );
}

/** Найближчий майбутній момент нагадування: Worker прокинеться саме тоді. */
export function nextEventReminderAt(
  events: readonly EventReminderCandidate[],
  now: Date,
): Date | null {
  const nowMs = now.getTime();
  let earliest: number | null = null;
  for (const event of events) {
    for (const lead of EVENT_REMINDER.leadMinutes) {
      const at = dueAt(event, lead);
      if (at > nowMs && (earliest === null || at < earliest)) earliest = at;
    }
  }
  return earliest === null ? null : new Date(earliest);
}
