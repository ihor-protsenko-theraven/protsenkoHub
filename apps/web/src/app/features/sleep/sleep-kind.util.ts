import { formatMinutes } from './sleep-clock';
import { SLEEP_UI } from './sleep.config';
import type { SleepKind, SleepPause } from './sleep.model';

export function sleepKindLabel(kind: SleepKind): string {
  switch (kind) {
    case 'NAP':
      return 'Денний сон';
    case 'NIGHT':
      return 'Ніч';
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

/** «Прокидалась 2 рази, разом 40 хв» — підсумок завершених нічних пробуджень. */
export function nightWakingsSummary(pauses: readonly SleepPause[]): string | null {
  const closed = pauses.filter((pause) => pause.endedAt !== null);
  if (!closed.length) return null;
  const totalMin = closed.reduce(
    (sum, pause) => sum + Math.max(0, new Date(pause.endedAt as string).getTime() - new Date(pause.startedAt).getTime()),
    0,
  ) / SLEEP_UI.minuteMs;
  const total = totalMin < 1 ? 'менше хвилини' : formatMinutes(Math.round(totalMin));
  return `Прокидалась ${closed.length} ${timesWord(closed.length)}, разом ${total}`;
}

function timesWord(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return 'разів';
  if (last === 1) return 'раз';
  if (last >= 2 && last <= 4) return 'рази';
  return 'разів';
}
