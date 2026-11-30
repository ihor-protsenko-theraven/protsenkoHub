export const PWA_STARTUP = {
  homePaths: ['/', '/app', '/app/home'],
  cacheDatabase: 'protsenko-hub-startup',
  cacheStore: 'home',
  ownerStorageKey: 'protsenko-pwa-home-owner',
  cacheMaxAgeMs: 24 * 60 * 60 * 1000,
  sessionRequestTimeoutMs: 25_000,
  sessionStartupTimeoutMs: 75_000,
  sessionRetryDelaysMs: [8_000, 15_000, 25_000],
} as const;
