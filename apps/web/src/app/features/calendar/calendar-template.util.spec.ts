import { applyCalendarTemplate } from './calendar-template.util';
import { CALENDAR_TEMPLATES } from './calendar.config';

const doctor = CALENDAR_TEMPLATES.find((item) => item.label === 'Лікар')!;
const vaccine = CALENDAR_TEMPLATES.find((item) => item.label === 'Щеплення')!;
const empty = { title: '', notes: '', startsAt: '', endsAt: '' };

describe('applyCalendarTemplate', () => {
  it('starts at the next full hour and ends after the template duration', () => {
    const result = applyCalendarTemplate(empty, doctor, new Date(2026, 11, 5, 9, 20));
    expect(result).toEqual({ title: 'Прийом у лікаря', notes: '', startsAt: '2026-12-05T10:00', endsAt: '2026-12-05T11:00' });
  });

  it('keeps an already chosen start and the notes someone typed', () => {
    const result = applyCalendarTemplate({ ...empty, startsAt: '2026-12-07T14:30', notes: 'Кабінет 12' }, vaccine);
    expect(result.startsAt).toBe('2026-12-07T14:30');
    expect(result.endsAt).toBe('2026-12-07T15:00');
    expect(result.notes).toBe('Кабінет 12');
  });

  it('adds the template note when there is none', () => {
    expect(applyCalendarTemplate(empty, vaccine, new Date(2026, 11, 5, 8, 0)).notes).toBe('Взяти картку щеплень.');
  });
});
