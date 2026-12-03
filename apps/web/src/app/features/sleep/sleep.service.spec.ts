import { sleepOutboxTestProviders } from './sleep-outbox.testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { SLEEP_WIDGET_BRIDGE } from './sleep-widget-bridge';
import { SleepService } from './sleep.service';

describe('SleepService daily total', () => {
  it('refreshes after a saved sleep even when an overview request is already running', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...sleepOutboxTestProviders(),
        provideHttpClient(),
        provideHttpClientTesting(),
        SleepService,
        { provide: SLEEP_WIDGET_BRIDGE, useValue: { refresh: vi.fn().mockResolvedValue(undefined) } },
      ],
    });
    const service = TestBed.inject(SleepService);
    const http = TestBed.inject(HttpTestingController);
    const url = '/api/v1/children/sleep';

    TestBed.tick();
    http.expectOne({ method: 'GET', url }).flush({ stats: { todaySleepMin: 120 } });
    await vi.waitFor(() => expect(service.overview.status()).toBe('resolved'));

    expect(service.overview.reload()).toBe(true);
    TestBed.tick();
    const oldOverview = http.expectOne({ method: 'GET', url });

    service.create({
      kind: 'NAP',
      startedAt: '2026-10-25T10:00:00.000Z',
      endedAt: '2026-10-25T11:00:00.000Z',
      notes: null,
    }).subscribe();
    http.expectOne({ method: 'POST', url }).flush({ session: { id: 'saved' } });
    oldOverview.flush({ stats: { todaySleepMin: 120 } });
    TestBed.tick();

    const refreshed = await vi.waitFor(() => {
      const [request] = http.match({ method: 'GET', url });
      if (!request) throw new Error('No overview refresh after saving sleep');
      return request;
    });
    refreshed.flush({ stats: { todaySleepMin: 180 } });
    TestBed.tick();
    await vi.waitFor(() => expect(service.overview.value()?.stats.todaySleepMin).toBe(180));
    http.verify();
  });
});

describe('SleepService freshness', () => {
  const url = '/api/v1/children/sleep';

  function setup(push?: { isEnabled: boolean; messages: Subject<object> }) {
    TestBed.configureTestingModule({
      providers: [
        ...sleepOutboxTestProviders(),
        provideHttpClient(),
        provideHttpClientTesting(),
        SleepService,
        { provide: SLEEP_WIDGET_BRIDGE, useValue: { refresh: vi.fn().mockResolvedValue(undefined) } },
        ...(push ? [{ provide: SwPush, useValue: push }] : []),
      ],
    });
    return { service: TestBed.inject(SleepService), http: TestBed.inject(HttpTestingController) };
  }

  it('reloads the overview when the other parent changes sleep', async () => {
    const messages = new Subject<object>();
    const { service, http } = setup({ isEnabled: true, messages });
    TestBed.tick();
    http.expectOne({ method: 'GET', url }).flush({ version: 1 });
    await vi.waitFor(() => expect(service.overview.status()).toBe('resolved'));

    messages.next({ notification: { tag: 'task-done-1' } });
    TestBed.tick();
    http.expectNone({ method: 'GET', url });

    messages.next({ notification: { tag: 'sleep-start-abc' } });
    TestBed.tick();
    await vi.waitFor(() => expect(http.match({ method: 'GET', url })).toHaveLength(1));
  });

  it('replaces a saved local copy with a server answer after the version check', async () => {
    const { service, http } = setup();
    TestBed.tick();
    http.expectOne({ method: 'GET', url }).flush(
      { version: 3, serverNow: new Date().toISOString() },
      { headers: { 'X-Pwa-Snapshot-Saved-At': '2026-12-02T08:00:00.000Z' } },
    );
    await vi.waitFor(() => expect(service.fromSnapshot()).toBe(true));

    service.refreshIfChanged();
    http.expectOne(`${url}/status`).flush({ version: 3 });
    TestBed.tick();
    await vi.waitFor(() => expect(http.match({ method: 'GET', url })).toHaveLength(1));
  });

  it('flags a failed version check so the page can warn about old data', async () => {
    const { service, http } = setup();
    TestBed.tick();
    http.expectOne({ method: 'GET', url }).flush({ version: 1, serverNow: new Date().toISOString() });
    await vi.waitFor(() => expect(service.overview.status()).toBe('resolved'));

    service.refreshIfChanged();
    http.expectOne(`${url}/status`).error(new ProgressEvent('offline'));
    expect(service.statusCheckFailed()).toBe(true);

    service.refreshIfChanged();
    http.expectOne(`${url}/status`).flush({ version: 1 });
    expect(service.statusCheckFailed()).toBe(false);
  });
});
