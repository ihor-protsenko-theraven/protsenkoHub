import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../../core/configs/api.config';
import { MOBILE_API_ORIGIN_TOKEN } from '../../core/configs/mobile-api.config';
import type {
  CachedSleepWidgetSnapshot,
  SleepWidgetBridge,
  SleepWidgetPlugin,
  SleepWidgetRuntime,
  SleepWidgetSnapshot,
  WidgetActionCredential,
  WidgetActionOptions,
} from './sleep-widget.model';

const noActionOptions = (): WidgetActionOptions => ({ actionCredential: null, apiOrigin: '' });

export const SLEEP_WIDGET_BRIDGE = new InjectionToken<SleepWidgetBridge>('SLEEP_WIDGET_BRIDGE', {
  providedIn: 'root',
  factory: () => {
    const apiOrigin = inject(MOBILE_API_ORIGIN_TOKEN);
    const writer = createSleepWidgetWriter({
      isNative: () => Capacitor.isNativePlatform(),
      plugin: registerPlugin<SleepWidgetPlugin>('SleepWidget'),
    });
    let actionCredential: WidgetActionCredential | null = null;
    const options = () => ({ actionCredential, apiOrigin });
    return {
      clear: () => writer.clear(),
      refresh: (http, isCurrent) => writer.refresh(http, isCurrent, options),
      publish: (snapshot, isCurrent) => writer.publish(snapshot, isCurrent, options),
      setActionCredential: (credential) => { actionCredential = credential; },
    };
  },
});

/**
 * Записує знімок сну в нативний віджет. Записи йдуть строго по черзі, а покоління відкидає
 * відповіді, які встигли застаріти (вихід з акаунта, новіший запит).
 */
export function createSleepWidgetWriter(runtime: SleepWidgetRuntime) {
  let cacheGeneration = 0;
  let writeQueue: Promise<void> = Promise.resolve();

  const enqueueWrite = (action: () => Promise<void>): Promise<void> => {
    const write = writeQueue.then(action, action);
    writeQueue = write.catch(() => undefined);
    return write;
  };

  const write = async (
    snapshot: SleepWidgetSnapshot,
    isCurrent: () => boolean,
    actionOptions: () => WidgetActionOptions,
  ): Promise<void> => {
    if (!runtime.isNative()) return;
    await enqueueWrite(async () => {
      if (!isCurrent()) return;
      const cached: CachedSleepWidgetSnapshot = {
        ...snapshot,
        receivedAt: new Date().toISOString(),
      };
      await runtime.plugin.setSnapshot({ snapshot: JSON.stringify(cached), ...actionOptions() });
    });
  };

  const clear = async (): Promise<void> => {
    if (!runtime.isNative()) return;
    cacheGeneration += 1;
    await enqueueWrite(() => runtime.plugin.clear());
  };

  const publish = (
    snapshot: SleepWidgetSnapshot,
    isCurrent: () => boolean,
    actionOptions: () => WidgetActionOptions = noActionOptions,
  ): Promise<void> => {
    const generation = ++cacheGeneration;
    return write(snapshot, () => generation === cacheGeneration && isCurrent(), actionOptions);
  };

  const refresh = async (
    http: HttpClient,
    isCurrent: () => boolean = () => true,
    actionOptions: () => WidgetActionOptions = noActionOptions,
  ): Promise<void> => {
    if (!runtime.isNative()) return;
    const generation = ++cacheGeneration;
    const isLatest = () => generation === cacheGeneration && isCurrent();
    try {
      const snapshot = await firstValueFrom(http.get<SleepWidgetSnapshot>(
        `${API_BASE_URL}/children/sleep/widget`,
        { withCredentials: true },
      ));
      if (isLatest()) await write(snapshot, isLatest, actionOptions);
    } catch (error) {
      if (isLatest() && error instanceof HttpErrorResponse && error.status === 401) {
        await clear();
      }
      throw error;
    }
  };

  return { clear, publish, refresh };
}
