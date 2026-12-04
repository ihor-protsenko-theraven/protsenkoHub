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
  maxContinuedSleepMs: 16 * 60 * 60_000,
  historyDays: 21,
  defaultEditLookbackMs: 60 * 60_000,
  napChoices: [2, 3, 4],
  /** Швидкі дії з іконки застосунку: /app/sleep?action=start|stop. */
  shortcutParam: 'action',
} as const;
