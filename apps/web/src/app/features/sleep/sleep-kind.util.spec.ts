import { nightWakingsSummary, sleepKindLabel } from './sleep-kind.util';

const at = (hh: number, mm: number) => new Date(2026, 11, 27, hh, mm).toISOString();

describe('sleep kind helpers', () => {
  it('labels both kinds', () => {
    expect(sleepKindLabel('NAP')).toBe('Денний сон');
    expect(sleepKindLabel('NIGHT')).toBe('Ніч');
  });

  it('sums finished night wakings with the right word form', () => {
    expect(nightWakingsSummary([
      { id: 'a', startedAt: at(2, 10), endedAt: at(2, 35) },
      { id: 'b', startedAt: at(4, 0), endedAt: at(4, 15) },
    ])).toBe('Прокидалась 2 рази, разом 40 хв');
    expect(nightWakingsSummary([{ id: 'a', startedAt: at(1, 0), endedAt: at(1, 5) }]))
      .toBe('Прокидалась 1 раз, разом 5 хв');
    expect(nightWakingsSummary([{ id: 'a', startedAt: at(1, 0), endedAt: new Date(new Date(at(1, 0)).getTime() + 20_000).toISOString() }]))
      .toBe('Прокидалась 1 раз, разом менше хвилини');
  });

  it('ignores a waking that is still going and returns nothing without wakings', () => {
    expect(nightWakingsSummary([{ id: 'a', startedAt: at(3, 0), endedAt: null }])).toBeNull();
    expect(nightWakingsSummary([])).toBeNull();
  });
});
