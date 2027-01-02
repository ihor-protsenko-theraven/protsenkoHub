import { SLEEP_OUTBOX } from './sleep-outbox.config';
import type { SleepOutboxAction, SleepOutboxRequest } from './sleep-outbox.model';
import type { SleepOverview, SleepSession } from './sleep.model';

export function sleepOutboxRequest(action: SleepOutboxAction): SleepOutboxRequest {
  switch (action.type) {
    case 'start':
      return { method: 'POST', path: SLEEP_OUTBOX.paths.start, body: { startedAt: action.at, ...(action.kind ? { kind: action.kind } : {}) } };
    case 'stop':
      return { method: 'POST', path: SLEEP_OUTBOX.paths.stop, body: { endedAt: action.at } };
    case 'pause':
      return { method: 'POST', path: SLEEP_OUTBOX.paths.pause, body: { startedAt: action.at } };
    case 'resume':
      return { method: 'POST', path: SLEEP_OUTBOX.paths.resume, body: { endedAt: action.at } };
    case 'delete':
      return { method: 'DELETE', path: `${SLEEP_OUTBOX.paths.sessions}/${action.sessionId}` };
    default: {
      const exhaustive: never = action.type;
      return exhaustive;
    }
  }
}

/**
 * Накладає дії з черги на огляд сервера. Сервер завжди має перевагу: дія, яка суперечить
 * його стану (наприклад, старт, коли сон уже записав другий з батьків), не застосовується.
 */
export function applySleepOutbox(
  overview: SleepOverview,
  actions: readonly SleepOutboxAction[],
  byName: string | null,
): SleepOverview {
  const serverNow = Date.parse(overview.serverNow);
  const relevant = actions.filter((action) => !action.sentAt || !(serverNow >= action.sentAt));
  if (!relevant.length) return overview;
  let result = overview;
  for (const action of relevant) {
    result = applyOne(result, action, byName);
  }
  return result;
}

function applyOne(overview: SleepOverview, action: SleepOutboxAction, byName: string | null): SleepOverview {
  const active = overview.active;
  switch (action.type) {
    case 'start': {
      if (active) return overview;
      const session: SleepSession = {
        id: `local-${action.id}`,
        kind: action.kind ?? overview.suggestedKind,
        startedAt: action.at,
        endedAt: null,
        notes: null,
        startedByName: byName,
        endedByName: null,
        updatedByName: null,
        pauses: [],
      };
      return { ...overview, active: session, awakeSince: null, nextSleepAt: null, prepareAt: null, activeStale: false };
    }
    case 'stop': {
      if (!active) return overview;
      const pauses = active.pauses.map((pause) => pause.endedAt ? pause : { ...pause, endedAt: action.at });
      const ended: SleepSession = { ...active, endedAt: action.at, endedByName: byName, pauses };
      return {
        ...overview,
        active: null,
        awakeSince: action.at,
        nextSleepAt: null,
        prepareAt: null,
        expectedWakeAt: null,
        activeStale: false,
        sessions: [ended, ...overview.sessions.filter((session) => session.id !== active.id)],
      };
    }
    case 'pause': {
      if (!active || active.pauses.some((pause) => pause.endedAt === null)) return overview;
      const pause = { id: `local-${action.id}`, startedAt: action.at, endedAt: null };
      return { ...overview, active: { ...active, pauses: [...active.pauses, pause] } };
    }
    case 'resume': {
      if (!active || !active.pauses.some((pause) => pause.endedAt === null)) return overview;
      const pauses = active.pauses.map((pause) => pause.endedAt ? pause : { ...pause, endedAt: action.at });
      return { ...overview, active: { ...active, pauses } };
    }
    case 'delete': {
      if (!active || active.id !== action.sessionId) return overview;
      const sessions = overview.sessions.filter((session) => session.id !== active.id);
      return {
        ...overview,
        active: null,
        awakeSince: sessions[0]?.endedAt ?? null,
        nextSleepAt: null,
        prepareAt: null,
        expectedWakeAt: null,
        activeStale: false,
        sessions,
      };
    }
    default: {
      const exhaustive: never = action.type;
      return exhaustive;
    }
  }
}
