import { sleepOutboxTestProviders } from './sleep-outbox.testing';
import { registerLocaleData } from '@angular/common';
import localeUk from '@angular/common/locales/uk';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { toLocalDateTime } from '../../shared/date-time.util';
import type { SleepOverview, SleepSession } from './sleep.model';
import { SleepPage } from './sleep.page';
import { SleepReminderService } from './sleep-reminder.service';
import { SleepService } from './sleep.service';
import { SleepTickerService } from './sleep-ticker.service';
import { SleepOutboxService } from './sleep-outbox.service';

registerLocaleData(localeUk);

describe('SleepPage', () => {
  it('continues the latest saved sleep from the idle tracker', async () => {
    const now = Date.now();
    const saved: SleepSession = {
      id: 'saved-1', kind: 'NAP', startedAt: new Date(now - 60 * 60_000).toISOString(),
      endedAt: new Date(now - 10 * 60_000).toISOString(), notes: null,
      startedByName: null, endedByName: null, updatedByName: null, pauses: [],
    };
    const overview = {
      serverNow: new Date(now).toISOString(), timeZone: 'Europe/Kyiv',
      profile: { babyName: 'Дитина', birthDate: null, ageWeeks: null, ageLabel: null,
        napTarget: null, updatedByName: null }, active: null,
      sessions: [saved], headline: '', detail: '', nextSleepAt: null, prepareAt: null,
      expectedWakeAt: null, wakeWindowMin: null, lifeWeek: null, weekNote: null,
      napTarget: null, basis: '', scheduleNote: null, howItWorks: [], disclaimer: '',
      awakeSince: null, suggestedKind: 'NAP', activeStale: false,
      todayBlocks: [], week: [], schedule: [], signals: [],
      stats: { todaySleepMin: 0, todayNapCount: 0, todayNapMin: 0, todayNightMin: 0,
        last24hSleepMin: 0, targetSleepMin: 0, sleepDebtMin: 0, weekAvgSleepMin: null,
        weekAvgNapCount: null, bedtimeClock: null, wakeClock: null,
        bedtimeSpreadMin: null, longestStretchMin: 0 },
    } satisfies SleepOverview;
    const continueSaved = vi.fn().mockReturnValue(of({ session: saved }));
    TestBed.configureTestingModule({ imports: [SleepPage], providers: [provideRouter([]), ...sleepOutboxTestProviders()] });
    TestBed.overrideComponent(SleepPage, { set: { providers: [
      SleepTickerService,
      { provide: SleepService, useValue: { widgetSyncError: signal(''), syncWidget: vi.fn(),
        overview: { status: () => 'resolved', hasValue: () => true, value: () => overview, reload: vi.fn() }, statusCheckFailed: signal(false), fromSnapshot: signal(false), continueSaved } },
      { provide: SleepReminderService, useValue: { supported: () => false, enabled: () => false,
        busy: () => false, available: () => false,
        config: { error: () => undefined, isLoading: () => false } } },
    ] } });

    const fixture = TestBed.createComponent(SleepPage);
    await fixture.whenStable();
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button')]
      .find((item) => item.textContent?.trim() === 'Продовжити останній сон');
    expect(button).toBeTruthy();
    expect([...((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'))]
      .some((item) => item.textContent?.trim() === 'Продовжити сон')).toBe(true);
    button?.click();
    await fixture.whenStable();
    expect(continueSaved).toHaveBeenCalledWith('saved-1');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Останній сон продовжено');
  });

  it('waits for an overview value while retrying the first failed load', async () => {
    const status = signal<'error' | 'reloading'>('error');
    const error = signal<Error | undefined>(new Error('Request failed'));
    const reload = vi.fn();

    TestBed.configureTestingModule({ imports: [SleepPage], providers: [provideRouter([]), ...sleepOutboxTestProviders()] });
    TestBed.overrideComponent(SleepPage, {
      set: {
        providers: [
          SleepTickerService,
          { provide: SleepService, useValue: { widgetSyncError: signal(''), syncWidget: vi.fn(), statusCheckFailed: signal(false), fromSnapshot: signal(false), overview: {
            status, error, hasValue: () => false, value: () => undefined, reload,
          } } },
          { provide: SleepReminderService, useValue: {} },
        ],
      },
    });

    const fixture = TestBed.createComponent(SleepPage);
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Не вдалося завантажити сон');

    status.set('reloading');
    error.set(undefined);
    fixture.detectChanges();
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Завантажуємо трекер');
    expect(reload).not.toHaveBeenCalled();
  });

  it('adds a past pause to the active sleep from the page', async () => {
    const now = Date.now();
    const active: SleepSession = {
      id: 'sleep-1', kind: 'NIGHT', startedAt: new Date(now - 7 * 3_600_000).toISOString(),
      endedAt: null, notes: null, startedByName: null, endedByName: null,
      updatedByName: null, pauses: [],
    };
    const overview: SleepOverview = {
      serverNow: new Date(now).toISOString(), timeZone: 'Europe/Kyiv', historyDays: 7,
      profile: { babyName: 'Дитина', birthDate: null, ageWeeks: null, ageLabel: null,
        napTarget: 3, updatedByName: null },
      active, sessions: [], headline: '', detail: '', nextSleepAt: null, prepareAt: null,
      expectedWakeAt: null, wakeWindowMin: null, lifeWeek: null, weekNote: null,
      napTarget: 3, basis: '', signals: [], schedule: [], scheduleNote: null,
      howItWorks: [], disclaimer: '', suggestedKind: 'NIGHT', activeStale: false,
      awakeSince: null, todayBlocks: [], week: [],
      stats: { todaySleepMin: 0, todayNapCount: 0, todayNapMin: 0, todayNightMin: 0,
        last24hSleepMin: 0, targetSleepMin: 0, sleepDebtMin: 0, weekAvgSleepMin: null,
        weekAvgNapCount: null, bedtimeClock: null, wakeClock: null,
        bedtimeSpreadMin: null, longestStretchMin: 0 },
    };
    const createSavedPause = vi.fn().mockReturnValue(of({ session: active }));
    const reload = vi.fn();

    TestBed.configureTestingModule({ imports: [SleepPage], providers: [provideRouter([]), ...sleepOutboxTestProviders()] });
    TestBed.overrideComponent(SleepPage, {
      set: {
        providers: [
          SleepTickerService,
          { provide: SleepService, useValue: { widgetSyncError: signal(''), syncWidget: vi.fn(), statusCheckFailed: signal(false), fromSnapshot: signal(false), overview: {
            status: () => 'resolved', hasValue: () => true, value: () => overview, reload,
          }, createSavedPause } },
          { provide: SleepReminderService, useValue: {
            supported: () => false, enabled: () => false, busy: () => false,
            available: () => false, config: { error: () => undefined, isLoading: () => false },
          } },
        ],
      },
    });

    const fixture = TestBed.createComponent(SleepPage);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const add = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Додати пробудження');
    expect(add).toBeTruthy();
    add?.click();
    await fixture.whenStable();

    const fields = root.querySelectorAll<HTMLInputElement>('.sleep-hero .saved-pause-form input');
    expect(fields).toHaveLength(2);
    fields[0]!.value = toLocalDateTime(new Date(now - 8 * 3_600_000).toISOString());
    fields[0]!.dispatchEvent(new Event('input', { bubbles: true }));
    fields[1]!.value = toLocalDateTime(new Date(now - 2 * 3_600_000).toISOString());
    fields[1]!.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    root.querySelector<HTMLFormElement>('.sleep-hero .saved-pause-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(root.textContent).toContain('Пауза має бути всередині сну');
    expect(createSavedPause).not.toHaveBeenCalled();

    fields[0]!.value = toLocalDateTime(new Date(now - 3 * 3_600_000).toISOString());
    fields[0]!.dispatchEvent(new Event('input', { bubbles: true }));
    fields[1]!.value = toLocalDateTime(new Date(now - 2 * 3_600_000).toISOString());
    fields[1]!.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    root.querySelector<HTMLFormElement>('.sleep-hero .saved-pause-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();

    expect(createSavedPause).toHaveBeenCalledWith('sleep-1', {
      startedAt: new Date(fields[0]!.value).toISOString(),
      endedAt: new Date(fields[1]!.value).toISOString(),
    });
    expect(root.textContent).toContain('Паузу додано.');
    expect(root.querySelector('.sleep-hero .saved-pause-form')).toBeNull();
  });

  describe('one-tap actions', () => {
    function overview(active: SleepSession | null): SleepOverview {
      const now = Date.now();
      return {
        serverNow: new Date(now).toISOString(), timeZone: 'Europe/Kyiv', historyDays: 7,
        profile: { babyName: 'Дитина', birthDate: null, ageWeeks: null, ageLabel: null, napTarget: 3, updatedByName: null },
        active, sessions: [], headline: '', detail: '', nextSleepAt: null, prepareAt: null,
        expectedWakeAt: null, wakeWindowMin: null, lifeWeek: null, weekNote: null,
        napTarget: 3, basis: '', signals: [], schedule: [], scheduleNote: null,
        howItWorks: [], disclaimer: '', suggestedKind: 'NIGHT', activeStale: false,
        awakeSince: null, todayBlocks: [], week: [],
        stats: { todaySleepMin: 0, todayNapCount: 0, todayNapMin: 0, todayNightMin: 0,
          last24hSleepMin: 0, targetSleepMin: 0, sleepDebtMin: 0, weekAvgSleepMin: null,
          weekAvgNapCount: null, bedtimeClock: null, wakeClock: null,
          bedtimeSpreadMin: null, longestStretchMin: 0 },
      };
    }

    async function render(active: SleepSession | null, activeStale = false) {
      const value = { ...overview(active), activeStale };
      TestBed.configureTestingModule({ imports: [SleepPage], providers: [provideRouter([]), ...sleepOutboxTestProviders()] });
      TestBed.overrideComponent(SleepPage, {
        set: {
          providers: [
            SleepTickerService,
            { provide: SleepService, useValue: { widgetSyncError: signal(''), syncWidget: vi.fn(), statusCheckFailed: signal(false), fromSnapshot: signal(false), overview: {
              status: () => 'resolved', hasValue: () => true, value: () => value, reload: vi.fn(),
            } } },
            { provide: SleepReminderService, useValue: {
              supported: () => false, enabled: () => false, busy: () => false,
              available: () => false, config: { error: () => undefined, isLoading: () => false },
            } },
          ],
        },
      });
      const record = vi.spyOn(TestBed.inject(SleepOutboxService), 'record');
      const fixture = TestBed.createComponent(SleepPage);
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      const button = (text: string) => [...root.querySelectorAll<HTMLButtonElement>('.sleep-hero button')]
        .find((item) => item.textContent?.trim() === text);
      return { root, record, button, fixture };
    }

    it('starts the suggested kind with one tap and offers the other kind next to it', async () => {
      const { record, button } = await render(null);
      expect(button('Денний сон')).toBeTruthy();
      button('Почати нічний сон')!.click();
      expect(record).toHaveBeenCalledWith('start', expect.objectContaining({ kind: 'NIGHT', at: undefined }));
    });

    it('starts the sleep a few minutes back from a chip', async () => {
      const { record, button } = await render(null);
      const before = Date.now();
      button('10 хв тому')!.click();
      const at = (record.mock.calls[0]![1] as { at: Date }).at.getTime();
      expect(before - at).toBeGreaterThanOrEqual(10 * 60_000 - 50);
      expect(before - at).toBeLessThan(10 * 60_000 + 1_000);
    });

    it('makes waking up the main action and calls a night pause a waking', async () => {
      const active: SleepSession = {
        id: 'sleep-1', kind: 'NIGHT', startedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
        endedAt: null, notes: null, startedByName: null, endedByName: null, updatedByName: null, pauses: [],
      };
      const { record, button } = await render(active);
      expect(button('Прокинулась')!.classList).toContain('button--primary');
      expect(button('Завершити')).toBeUndefined();
      button('Прокинулась уночі')!.click();
      expect(record).toHaveBeenCalledWith('pause', expect.anything());
      button('5 хв тому')!.click();
      expect(record).toHaveBeenCalledWith('stop', expect.objectContaining({ at: expect.any(Date) }));
    });

    it('asks for the wake-up time of a forgotten sleep and lets the parent delete it', async () => {
      const active: SleepSession = {
        id: 'sleep-1', kind: 'NIGHT', startedAt: new Date(Date.now() - 41 * 3_600_000).toISOString(),
        endedAt: null, notes: null, startedByName: null, endedByName: null, updatedByName: null, pauses: [],
      };
      const { root, record, button, fixture } = await render(active, true);
      button('Прокинулась')!.click();
      await fixture.whenStable();
      expect(record).not.toHaveBeenCalled();
      expect(root.textContent).toContain('Один сон не довший за 16 годин');

      button('Видалити запис')!.click();
      await fixture.whenStable();
      expect(record).not.toHaveBeenCalled();
      button('Видалити')!.click();
      expect(record).toHaveBeenCalledWith('delete', expect.objectContaining({ sessionId: 'sleep-1' }));
    });
  });
});
