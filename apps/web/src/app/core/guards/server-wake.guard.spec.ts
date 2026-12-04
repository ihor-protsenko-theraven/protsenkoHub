import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { SERVER_WAKE } from '../configs/server-wake.config';
import { SILENT_API_ERROR } from '../toast/api-error.interceptor';
import { serverWakeGuard } from './server-wake.guard';

const url = '/api/v1/health';
const run = () => TestBed.runInInjectionContext(() =>
  serverWakeGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));

describe('serverWakeGuard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('pings the server without blocking navigation, at most once a minute, and retries after a failure', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    let now = 10_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    expect(run()).toBe(true);
    const first = http.expectOne(url);
    expect(first.request.context.get(SILENT_API_ERROR)).toBe(true);
    first.flush({ ok: true });

    now += SERVER_WAKE.minIntervalMs - 1;
    expect(run()).toBe(true);
    http.expectNone(url);

    now += 1;
    run();
    http.expectOne(url).error(new ProgressEvent('offline'));

    // Невдалий пінг не рахується: наступний перехід будить сервер знову.
    run();
    http.expectOne(url).flush({ ok: true });
    http.verify();
  });
});
