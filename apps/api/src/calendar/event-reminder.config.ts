export const EVENT_REMINDER = {
  /** За день і за годину до початку події. */
  leadMinutes: [24 * 60, 60] as const,
  minuteMs: 60_000,
  /** Сервер може прокидатися до хвилини: запізніле нагадування в цих межах ще має сенс. */
  sendWindowMs: 15 * 60_000,
  /** Наскільки вперед шукати найближче нагадування для розкладу Worker'а. */
  lookAheadMs: 32 * 24 * 60 * 60_000,
  candidateLimit: 50,
  deliveryRetentionMs: 45 * 24 * 60 * 60_000,
  pushTtlSeconds: 60 * 60,
  pushTimeoutMs: 10_000,
  publicPath: '/app/calendar',
  copy: {
    dayTitle: 'Завтра',
    hourTitle: 'Через годину',
  },
} as const;
