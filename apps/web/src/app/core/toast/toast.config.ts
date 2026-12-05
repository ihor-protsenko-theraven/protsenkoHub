export const TOAST_CONFIG = {
  successDurationMs: 6000,
  maxVisible: 3,
  /** Скільки секунд можна скасувати видалення, перш ніж запит піде на сервер. */
  undoMs: 5000,
  undoLabel: 'Скасувати',
  connectivityErrorMessage: 'Немає зв’язку із сервером. Перевірте інтернет і спробуйте ще раз.',
} as const;
