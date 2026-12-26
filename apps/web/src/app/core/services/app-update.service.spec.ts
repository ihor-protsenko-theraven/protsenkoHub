import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { SwUpdate, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { APP_UPDATE } from '../configs/app-update.config';
import { AppUpdateService, isChunkError } from './app-update.service';

function setup() {
  const versionUpdates = new Subject<VersionEvent>();
  const unrecoverable = new Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>();
  const updates = {
    isEnabled: true,
    versionUpdates,
    unrecoverable,
    activateUpdate: vi.fn(async () => true),
    checkForUpdate: vi.fn(async () => false),
  };
  const reload = vi.fn();
  let visibility: DocumentVisibilityState = 'visible';
  const listeners: (() => void)[] = [];
  const storage = new Map<string, string>();
  const document = {
    location: { reload },
    get visibilityState() { return visibility; },
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    removeEventListener: () => undefined,
    defaultView: {
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    },
  };
  TestBed.configureTestingModule({
    providers: [{ provide: SwUpdate, useValue: updates }, { provide: DOCUMENT, useValue: document }],
  });
  const service = TestBed.inject(AppUpdateService);
  const ready = () => versionUpdates.next({ type: 'VERSION_READY' } as VersionEvent);
  const show = (state: DocumentVisibilityState) => { visibility = state; listeners.forEach((listener) => listener()); };
  return { service, updates, reload, ready, show, unrecoverable, storage };
}

describe('AppUpdateService', () => {
  afterEach(() => vi.useRealTimers());

  it('switches to a new version at once while the startup screen is visible', async () => {
    const { service, updates, reload, ready } = setup();
    service.start(() => true);
    ready();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(updates.activateUpdate).toHaveBeenCalledOnce();
  });

  it('waits until the app returns from the background when a page is open', async () => {
    const { service, reload, ready, show } = setup();
    service.start(() => false);
    ready();
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    show('hidden');
    show('visible');
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it('reloads when the service worker cache is broken', () => {
    const { service, reload, unrecoverable } = setup();
    service.start(() => false);
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'evicted' });
    expect(reload).toHaveBeenCalledOnce();
  });

  it('checks for a new version on return from the background at most every 30 minutes', () => {
    vi.useFakeTimers();
    const { service, updates, show } = setup();
    service.start(() => false);
    show('visible');
    expect(updates.checkForUpdate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(APP_UPDATE.checkIntervalMs);
    show('visible');
    show('visible');
    expect(updates.checkForUpdate).toHaveBeenCalledOnce();
  });

  it('reloads once for a missing chunk and not again within a minute', () => {
    const { service, reload } = setup();
    const error = new TypeError('Failed to fetch dynamically imported module: /chunk-OLD.js');
    expect(service.recoverFromChunkError(error)).toBe(true);
    expect(service.recoverFromChunkError(error)).toBe(false);
    expect(service.recoverFromChunkError(new Error('other'))).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('recognises chunk errors from different browsers', () => {
    expect(isChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
  });
});
