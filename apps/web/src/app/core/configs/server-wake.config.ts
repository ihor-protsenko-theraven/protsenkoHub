export const SERVER_WAKE = {
  /** Легкий liveness без запиту в базу: будить Render, але не Neon/Supabase. */
  path: '/health',
  /** Повторний пінг не частіше: сервер і так не засне, поки ним користуються. */
  minIntervalMs: 60_000,
} as const;
