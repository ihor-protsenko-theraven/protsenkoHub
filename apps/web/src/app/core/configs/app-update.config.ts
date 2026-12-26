/** Оновлення встановленого застосунку (service worker) і відновлення після зламаного кешу. */
export const APP_UPDATE = {
  /** Як часто питати сервер про нову версію, коли застосунок повертається з фону. */
  checkIntervalMs: 30 * 60_000,
  /** Позначка останнього аварійного перезавантаження: не перезавантажуємо частіше, ніж раз на хвилину. */
  reloadMarkerKey: 'protsenko-chunk-reload-at',
  reloadCooldownMs: 60_000,
  /** Повідомлення браузерів, коли файл старої версії застосунку вже зник із сервера. */
  chunkErrorPatterns: [
    /Failed to fetch dynamically imported module/i,
    /error loading dynamically imported module/i,
    /Importing a module script failed/i,
    /ChunkLoadError/i,
  ],
} as const;
