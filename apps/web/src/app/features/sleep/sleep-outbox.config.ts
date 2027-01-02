export const SLEEP_OUTBOX = {
  storageKeyPrefix: 'protsenko-sleep-outbox:',
  /** Паузи між повторами, поки сервер прокидається або немає мережі. Останнє значення повторюється. */
  retryDelaysMs: [3_000, 8_000, 15_000, 30_000, 60_000],
  /** Прийняту дію ще стільки показуємо поверх огляду, поки не прийде новіший. */
  sentOverlayMs: 3 * 60_000,
  /** Сервер не прийме старт активного сну, старший за 16 годин. Інших дій це не стосується. */
  maxStartAgeMs: 16 * 60 * 60_000,
  /** Старт і пробудження ближче за хвилину сервер відхиляє: таку пару просто скасовуємо. */
  minSessionMs: 60_000,
  paths: {
    sessions: '/children/sleep',
    start: '/children/sleep/start',
    stop: '/children/sleep/stop',
    pause: '/children/sleep/pause',
    resume: '/children/sleep/resume',
  },
  copy: {
    pending: 'Збережено на телефоні. Надішлемо, щойно сервер відповість.',
    resumed: 'Сон уже записав другий з батьків. Лишили його час початку.',
    rejected: 'Сервер не прийняв дію зі сном',
  },
} as const;
