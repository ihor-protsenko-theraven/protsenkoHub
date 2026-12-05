import { toLocalDateTime } from '../../shared/date-time.util';
import { CALENDAR_UI } from './calendar.config';
import type { CalendarEventForm, CalendarTemplate } from './calendar.model';

/**
 * Заповнює форму з шаблону: назва й нотатка, початок — уже вибраний або найближча повна година,
 * кінець — початок плюс тривалість шаблону. Нотатку, яку вже написали, не перезаписує.
 */
export function applyCalendarTemplate(
  form: CalendarEventForm,
  template: CalendarTemplate,
  now: Date = new Date(),
): CalendarEventForm {
  const chosen = form.startsAt ? new Date(form.startsAt) : null;
  const start = chosen && Number.isFinite(chosen.getTime())
    ? chosen
    : new Date(Math.ceil(now.getTime() / CALENDAR_UI.hourMs) * CALENDAR_UI.hourMs);
  const end = new Date(start.getTime() + template.durationMin * CALENDAR_UI.minuteMs);
  return {
    title: template.title,
    notes: form.notes.trim() ? form.notes : template.notes ?? '',
    startsAt: toLocalDateTime(start.toISOString()),
    endsAt: toLocalDateTime(end.toISOString()),
  };
}
