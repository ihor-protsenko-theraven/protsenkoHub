import type { HttpClient } from '@angular/common/http';
type SleepWidgetState = 'idle' | 'sleeping' | 'paused' | 'stale';

export interface SleepWidgetSnapshot {
  schemaVersion: 1;
  serverNow: string;
  timeZone: string;
  childName: string;
  state: SleepWidgetState;
  nextSleepAt: string | null;
  lastSleep: {
    kind: 'NAP' | 'NIGHT';
    startedAt: string;
    endedAt: string;
    asleepMs: number;
  } | null;
  active: {
    sessionId: string;
    revision: number;
    kind: 'NAP' | 'NIGHT';
    startedAt: string;
    pauseStartedAt: string | null;
    asleepMs: number;
    pauseCount: number;
  } | null;
}

export interface CachedSleepWidgetSnapshot extends SleepWidgetSnapshot {
  receivedAt: string;
}

export interface WidgetActionCredential {
  token: string;
  expiresAt: string;
}

export interface WidgetActionOptions {
  actionCredential: WidgetActionCredential | null;
  apiOrigin: string;
}

export interface SleepWidgetPlugin {
  setSnapshot(options: {
    snapshot: string;
    actionCredential: WidgetActionCredential | null;
    apiOrigin: string;
  }): Promise<void>;
  clear(): Promise<void>;
}

/** Платформа й нативний плагін, які міст отримує явно: так тести не залежать від мока модуля. */
export interface SleepWidgetRuntime {
  isNative(): boolean;
  plugin: SleepWidgetPlugin;
}

export interface SleepWidgetBridge {
  clear(): Promise<void>;
  refresh(http: HttpClient, isCurrent?: () => boolean): Promise<void>;
  publish(snapshot: SleepWidgetSnapshot, isCurrent: () => boolean): Promise<void>;
  setActionCredential(credential: WidgetActionCredential | null): void;
}
