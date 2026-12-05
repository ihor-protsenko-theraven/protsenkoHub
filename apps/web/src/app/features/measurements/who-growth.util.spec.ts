import { ageInDays, centileCurve, lmsAt, percentileFromZ, valueAtZ, zScore } from './who-growth.util';
import { WHO_GROWTH } from './who-growth.data';

const girlsWeight = WHO_GROWTH.weight.GIRL;

describe('WHO growth standards', () => {
  it('matches the WHO median weight for girls at birth, 6 and 12 months', () => {
    expect(valueAtZ(lmsAt(girlsWeight, 0), 0)).toBeCloseTo(3.23, 2);
    expect(valueAtZ(lmsAt(girlsWeight, 183), 0)).toBeCloseTo(7.30, 1);
    expect(valueAtZ(lmsAt(girlsWeight, 365), 0)).toBeCloseTo(8.95, 1);
  });

  it('turns a measurement into a percentile and back', () => {
    const lms = lmsAt(girlsWeight, 159);
    const median = valueAtZ(lms, 0);
    expect(percentileFromZ(zScore(median, lms))).toBe(50);
    expect(percentileFromZ(zScore(valueAtZ(lms, 1.8808), lms))).toBe(97);
    expect(percentileFromZ(zScore(valueAtZ(lms, -1.0364), lms))).toBe(15);
  });

  it('draws a curve with one point per table step', () => {
    const curve = centileCurve(girlsWeight, 0, 28);
    expect(curve.map((point) => point.ageDays)).toEqual([0, 7, 14, 21, 28]);
    expect(curve[4].value).toBeGreaterThan(curve[0].value);
  });

  it('counts age in calendar days', () => {
    expect(ageInDays('2026-06-01', '2026-11-07T00:00:00.000Z')).toBe(159);
  });
});
