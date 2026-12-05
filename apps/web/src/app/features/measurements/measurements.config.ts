import { MeasurementFormModel } from './measurements.model';

export const MEASUREMENT_FILTERS = [
  { value: 'ALL', label: 'Усі' },
  { value: 'weight', label: 'Вага' },
  { value: 'height', label: 'Зріст' },
  { value: 'head', label: 'Голова' },
] as const;

export type MeasurementFilter = (typeof MEASUREMENT_FILTERS)[number]['value'];

export const createEmptyMeasurementForm = (): MeasurementFormModel => {
  const today = new Date().toISOString().slice(0, 10);
  return {
    measuredAt: today,
    weightKg: '',
    heightCm: '',
    headCircumferenceCm: '',
    notes: '',
  };
};

/** Підказки в порожніх полях: приклад, а після першого запису — останнє значення. */
export const MEASUREMENT_PLACEHOLDERS = {
  examples: { weight: 'наприклад, 8.45', height: 'наприклад, 71.0', head: 'наприклад, 43.5' },
  lastPrefix: 'минулого разу',
} as const;

/** Графік росту за нормами ВООЗ. */
export const GROWTH_CHART = {
  dayMs: 86_400_000,
  daysPerMonth: 30.4375,
  /** Межі за віком: стандарти ВООЗ тут до 24 міс. */
  maxDays: 735,
  /** Показуємо щонайменше пів року і ще 2 міс. наперед від віку дитини. */
  minMonths: 6,
  aheadMonths: 2,
  /** Розміри графіка в пікселях екрана: ширина — як у картки. */
  defaultWidth: 600,
  panelInsetPx: 42,
  wideFrom: 520,
  heightNarrow: 240,
  heightWide: 300,
  /** z-оцінки перцентилів 3, 15, 50, 85, 97. */
  z: { p3: -1.8808, p15: -1.0364, p50: 0, p85: 1.0364, p97: 1.8808 },
  metrics: [
    { value: 'weight', label: 'Вага', unit: 'кг', digits: 2 },
    { value: 'height', label: 'Зріст', unit: 'см', digits: 1 },
    { value: 'head', label: 'Голова', unit: 'см', digits: 1 },
  ],
} as const;
