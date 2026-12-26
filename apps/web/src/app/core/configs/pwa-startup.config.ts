export const PWA_STARTUP = {
  cacheDatabase: 'protsenko-hub-startup',
  cacheVersion: 2,
  cacheStore: 'snapshots',
  ownerStorageKey: 'protsenko-pwa-home-owner',
  snapshotPaths: [
    '/home', '/auth/family', '/events', '/shopping/items', '/shopping/lists',
    '/children/tasks', '/children/sleep', '/children/measurements',
    '/feeding/records', '/contacts', '/sleep-reminders/config',
  ],
  cacheMaxAgeMs: 24 * 60 * 60 * 1000,
  // Відповідь із локальної копії позначена цим заголовком: екран може попередити про старі дані.
  snapshotHeader: 'X-Pwa-Snapshot-Saved-At',
  sessionRequestTimeoutMs: 25_000,
  sessionStartupTimeoutMs: 75_000,
  sessionRetryDelaysMs: [8_000, 15_000, 25_000],
  // Якщо сервер не відповів за цей час, він, найімовірніше, прокидається після сну на Render.
  slowStartHintMs: 5_000,
  copy: {
    connecting: 'Підключаємося до сервера…',
    waking: 'Сервер прокидається, це може тривати до хвилини.',
    failed: 'Не вдалося підключитися до сервера.',
  },
} as const;
