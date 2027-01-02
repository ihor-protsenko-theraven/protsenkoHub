import type { SleepKind } from './sleep.model';

export const SLEEP_UI = {
  tickMs: 1000,
  // Дешева перевірка версії (/children/sleep/status), поки сторінка видима.
  pollMs: 30_000,
  guidanceRefreshMs: 15 * 60_000,
  // Захист від подвійного оновлення, коли focus і visibilitychange приходять разом.
  visibilityMinGapMs: 3_000,
  // Push про сон від другого з батьків одразу оновлює відкриту сторінку.
  pushTagPrefix: 'sleep-',
  minuteMs: 60_000,
  /** Один запис сну на сервері не довший за 16 годин. */
  maxSleepMs: 16 * 60 * 60_000,
  historyDays: 21,
  defaultEditLookbackMs: 60 * 60_000,
  napChoices: [2, 3, 4],
  /** Швидкі дії з іконки застосунку: /app/sleep?action=start|stop. */
  shortcutParam: 'action',
} as const;

/** «Заснула / прокинулась N хв тому»: один дотик замість поля дати вночі. */
export const SLEEP_QUICK_OFFSETS_MIN = [5, 10, 15, 30] as const;

export const SLEEP_ACTIONS = {
  wake: 'Прокинулась',
  remove: 'Видалити запис',
  resolveStale: 'Завершити або видалити',
  start: { NAP: 'Почати денний сон', NIGHT: 'Почати нічний сон' },
  other: { NAP: 'Денний сон', NIGHT: 'Нічний сон' },
} as const satisfies { wake: string; remove: string; resolveStale: string; start: Record<SleepKind, string>; other: Record<SleepKind, string> };

export interface SleepPauseCopy {
  /** Кнопка, що відкриває перерву. */
  pause: string;
  /** Кнопка, що її закриває. */
  resume: string;
  /** Підпис над таймером, поки перерва триває. */
  running: string;
  /** Рядок у списку перерв. */
  item: string;
  /** Стан над таймером сну, поки перерва триває. */
  caption: string;
  pausedNotice: string;
  resumedNotice: string;
}

/** Уночі перерва — це нічне пробудження, і так її й називаємо. */
export const SLEEP_PAUSE_COPY: Record<SleepKind, SleepPauseCopy> = {
  NAP: {
    pause: 'Пауза',
    resume: 'Продовжити сон',
    running: 'Пауза триває',
    item: 'Пауза',
    caption: 'На паузі',
    pausedNotice: 'Сон на паузі.',
    resumedNotice: 'Сон продовжено.',
  },
  NIGHT: {
    pause: 'Прокинулась уночі',
    resume: 'Знову заснула',
    running: 'Не спить уночі',
    item: 'Пробудження',
    caption: 'Прокинулась уночі',
    pausedNotice: 'Записали нічне пробудження.',
    resumedNotice: 'Знову спить.',
  },
};
