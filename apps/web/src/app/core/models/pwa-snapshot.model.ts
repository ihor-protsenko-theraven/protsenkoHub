export interface PwaSnapshot<T> {
  readonly owner: string;
  readonly url: string;
  readonly savedAt: number;
  readonly body: T;
}
