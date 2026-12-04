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
