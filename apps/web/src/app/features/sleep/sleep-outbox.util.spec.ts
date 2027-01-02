import { applySleepOutbox, sleepOutboxRequest } from './sleep-outbox.util';
import type { SleepOutboxAction } from './sleep-outbox.model';
import type { SleepOverview, SleepSession } from './sleep.model';

const serverNow = '2026-12-03T10:00:00.000Z';

function overview(active: SleepSession | null = null): SleepOverview {
  return {
    serverNow,
    timeZone: 'Europe/Kyiv',
    active,
    sessions: [],
    suggestedKind: 'NAP',
    awakeSince: '2026-12-03T08:00:00.000Z',
    nextSleepAt: '2026-12-03T10:30:00.000Z',
    prepareAt: null,
    expectedWakeAt: null,
    activeStale: false,
  } as unknown as SleepOverview;
}

const sleeping: SleepSession = {
  id: 'server-1', kind: 'NAP', startedAt: '2026-12-03T09:00:00.000Z', endedAt: null,
  notes: null, startedByName: 'Тато', endedByName: null, updatedByName: null, pauses: [],
};

const action = (type: SleepOutboxAction['type'], at: string, extra: Partial<SleepOutboxAction> = {}): SleepOutboxAction =>
  ({ id: `${type}-${at}`, type, at, ...extra });

describe('sleep outbox overlay', () => {
  it('shows a queued start at the tap time without waiting for the server', () => {
    const result = applySleepOutbox(overview(), [action('start', '2026-12-03T10:01:00.000Z', { kind: 'NIGHT' })], 'Мама');
    expect(result.active?.startedAt).toBe('2026-12-03T10:01:00.000Z');
    expect(result.active?.kind).toBe('NIGHT');
    expect(result.active?.startedByName).toBe('Мама');
    expect(result.awakeSince).toBeNull();
  });

  it('keeps the server sleep when the other parent already started it', () => {
    const result = applySleepOutbox(overview(sleeping), [action('start', '2026-12-03T10:01:00.000Z')], 'Мама');
    expect(result.active).toBe(sleeping);
  });

  it('applies pause, resume and stop in tap order', () => {
    const result = applySleepOutbox(overview(sleeping), [
      action('pause', '2026-12-03T10:05:00.000Z'),
      action('resume', '2026-12-03T10:10:00.000Z'),
      action('stop', '2026-12-03T10:20:00.000Z'),
    ], 'Мама');
    expect(result.active).toBeNull();
    expect(result.awakeSince).toBe('2026-12-03T10:20:00.000Z');
    expect(result.sessions[0]?.pauses).toEqual([
      expect.objectContaining({ startedAt: '2026-12-03T10:05:00.000Z', endedAt: '2026-12-03T10:10:00.000Z' }),
    ]);
  });

  it('stops overlaying an accepted action once a newer server overview arrives', () => {
    const accepted = action('start', '2026-12-03T09:58:00.000Z', { sentAt: Date.parse('2026-12-03T09:59:00.000Z') });
    expect(applySleepOutbox(overview(), [accepted], null).active).toBeNull();
    const older = { ...overview(), serverNow: '2026-12-03T09:58:30.000Z' };
    expect(applySleepOutbox(older, [accepted], null).active?.startedAt).toBe('2026-12-03T09:58:00.000Z');
  });

  it('removes only the sleep it was asked to delete', () => {
    const stale = { ...overview(sleeping), activeStale: true, sessions: [sleeping] };
    const result = applySleepOutbox(stale, [action('delete', serverNow, { sessionId: 'server-1' })], null);
    expect(result).toMatchObject({ active: null, activeStale: false, sessions: [] });
    expect(applySleepOutbox(stale, [action('delete', serverNow, { sessionId: 'other' })], null).active).toBe(sleeping);
    expect(sleepOutboxRequest(action('delete', serverNow, { sessionId: 'server-1' })))
      .toEqual({ method: 'DELETE', path: '/children/sleep/server-1' });
  });

  it('sends the tap time to the API, not the delivery time', () => {
    expect(sleepOutboxRequest(action('start', '2026-12-03T10:01:00.000Z', { kind: 'NAP' })))
      .toEqual({ method: 'POST', path: '/children/sleep/start', body: { startedAt: '2026-12-03T10:01:00.000Z', kind: 'NAP' } });
    expect(sleepOutboxRequest(action('stop', '2026-12-03T10:21:00.000Z')))
      .toEqual({ method: 'POST', path: '/children/sleep/stop', body: { endedAt: '2026-12-03T10:21:00.000Z' } });
  });
});
