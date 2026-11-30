export interface CachedHomePreview {
  readonly savedAt: number;
  readonly events: ReadonlyArray<{ id: string; title: string; startsAt: string }>;
  readonly tasks: ReadonlyArray<{ id: string; title: string }>;
  readonly shopping: ReadonlyArray<{ id: string; name: string }>;
}
