export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME = {
  /** Той самий ключ читає inline-скрипт в index.html, щоб тема стала до завантаження застосунку. */
  storageKey: 'protsenko-theme',
  /** Колір рядка стану телефона для кожної теми. */
  barColors: { light: '#f7f3f8', dark: '#1d1622' },
  options: [
    { value: 'system', label: 'Авто' },
    { value: 'light', label: 'Світла' },
    { value: 'dark', label: 'Темна' },
  ] as ReadonlyArray<{ value: ThemeMode; label: string }>,
} as const;
