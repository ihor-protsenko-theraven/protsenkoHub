import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/services/auth.service';
import { SLEEP_OUTBOX } from './sleep-outbox.config';
import { SleepOutboxService } from './sleep-outbox.service';

const user = { userId: 'mom', displayName: 'Мама' };
const startUrl = '/api/v1/children/sleep/start';
const stopUrl = '/api/v1/children/sleep/stop';

function setup(readOnly = true) {
  localStorage.clear();
  const auth = { user: signal(user), readOnly: signal(readOnly) };
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth }],
  });
  return { auth, outbox: TestBed.inject(SleepOutboxService), http: TestBed.inject(HttpTestingController) };
}

describe('SleepOutboxService', () => {
  afterEach(() => vi.useRealTimers());

  it('records the tap while the server is waking up and sends it with the tap time later', async () => {
    const { auth, outbox, http } = setup(true);
    const tap = new Date('2026-12-03T10:01:00.000Z');
    outbox.record('start', { kind: 'NIGHT', at: tap });

    http.expectNone(startUrl);
    expect(outbox.pending()).toHaveLength(1);
    expect(localStorage.getItem(SLEEP_OUTBOX.storageKeyPrefix + 'mom')).toContain('2026-12-03T10:01:00.000Z');

    auth.readOnly.set(false);
    TestBed.tick();
    const request = http.expectOne(startUrl);
    expect(request.request.body).toEqual({ startedAt: '2026-12-03T10:01:00.000Z', kind: 'NIGHT' });
    request.flush({ resumed: false });
    await vi.waitFor(() => expect(outbox.pending()).toHaveLength(0));
    expect(outbox.synced()).toBe(1);
  });

  it('keeps the action and retries while the server answers 503', async () => {
    vi.useFakeTimers();
    const { outbox, http } = setup(false);
    outbox.record('start', { at: new Date() });
    http.expectOne(startUrl).flush(null, { status: 503, statusText: 'Waking' });
    await vi.advanceTimersByTimeAsync(0);
    expect(outbox.pending()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(SLEEP_OUTBOX.retryDelaysMs[0]);
    http.expectOne(startUrl).flush({ resumed: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(outbox.pending()).toHaveLength(0);
    expect(outbox.notice()).toBe(SLEEP_OUTBOX.copy.resumed);
  });

  it('drops an action the server rejects and says why', async () => {
    const { outbox, http } = setup(false);
    outbox.record('stop', { at: new Date() });
    http.expectOne(stopUrl).flush({ message: 'Зараз немає активного сну.' }, { status: 409, statusText: 'Conflict' });
    await vi.waitFor(() => expect(outbox.pending()).toHaveLength(0));
    expect(outbox.error()).toContain('Зараз немає активного сну.');
  });

  it('cancels a start that is stopped within a minute before it reaches the server', () => {
    const { outbox, http } = setup(true);
    outbox.record('start', { at: new Date('2026-12-03T10:00:00.000Z') });
    outbox.record('stop', { at: new Date('2026-12-03T10:00:30.000Z') });
    expect(outbox.pending()).toHaveLength(0);
    http.verify();
  });
});
