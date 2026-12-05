import { GROWTH_CHART } from './measurements.config';
import type { GrowthCurvePoint, WhoLmsTable } from './measurements.model';
import { WHO_LMS_STEP_DAYS } from './who-growth.data';

type Lms = readonly [number, number, number];

/** LMS для точного віку: лінійна інтерполяція між сусідніми тижнями таблиці ВООЗ. */
export function lmsAt(table: WhoLmsTable, ageDays: number): Lms {
  const position = Math.min(Math.max(ageDays, 0) / WHO_LMS_STEP_DAYS, table.length - 1);
  const low = Math.floor(position);
  const high = Math.min(low + 1, table.length - 1);
  const t = position - low;
  const a = table[low];
  const b = table[high];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Значення показника для z-оцінки (формула LMS ВООЗ). */
export function valueAtZ([l, m, s]: Lms, z: number): number {
  return l === 0 ? m * Math.exp(s * z) : m * Math.pow(1 + l * s * z, 1 / l);
}

/** z-оцінка виміру: на скільки стандартних відхилень він від медіани. */
export function zScore(value: number, [l, m, s]: Lms): number {
  return l === 0 ? Math.log(value / m) / s : (Math.pow(value / m, l) - 1) / (l * s);
}

/** Перцентиль із z-оцінки (нормальний розподіл), округлений до цілого в межах 1–99. */
export function percentileFromZ(z: number): number {
  const p = 0.5 * (1 + erf(z / Math.SQRT2)) * 100;
  return Math.min(99, Math.max(1, Math.round(p)));
}

/** Крива перцентиля від народження до `maxDays` з кроком таблиці. */
export function centileCurve(table: WhoLmsTable, z: number, maxDays: number): GrowthCurvePoint[] {
  const points: GrowthCurvePoint[] = [];
  for (let day = 0; day <= maxDays; day += WHO_LMS_STEP_DAYS) {
    points.push({ ageDays: day, value: valueAtZ(lmsAt(table, day), z) });
  }
  return points;
}

/** Вік у днях на дату виміру (обидві дати — календарні дні, без часових поясів). */
export function ageInDays(birthDate: string, measuredAt: string): number {
  const birth = Date.parse(`${birthDate.slice(0, 10)}T00:00:00Z`);
  const measured = Date.parse(`${measuredAt.slice(0, 10)}T00:00:00Z`);
  return Math.round((measured - birth) / GROWTH_CHART.dayMs);
}

/** Наближення функції помилок (Abramowitz–Stegun 7.1.26), точність ~1e-7. */
function erf(x: number): number {
  const sign = Math.sign(x);
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}
