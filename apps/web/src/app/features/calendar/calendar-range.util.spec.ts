import { formatEventRange } from './calendar-range.util';

describe('formatEventRange', () => {
  const now = new Date(2026, 11, 27, 12);

  it('shows one date and a time span for a same-day event this year', () => {
    expect(formatEventRange(new Date(2026, 11, 2, 18).toISOString(), new Date(2026, 11, 2, 19).toISOString(), now))
      .toBe('2 грудня, 18:00–19:00');
  });

  it('shows both dates when the event crosses midnight', () => {
    expect(formatEventRange(new Date(2026, 11, 2, 22).toISOString(), new Date(2026, 11, 3, 7).toISOString(), now))
      .toBe('2 грудня, 22:00 – 3 грудня, 07:00');
  });

  it('adds the year for another year', () => {
    expect(formatEventRange(new Date(2027, 0, 5, 9).toISOString(), new Date(2027, 0, 5, 10).toISOString(), now))
      .toBe('5 січня 2027 р., 09:00–10:00');
  });
});
