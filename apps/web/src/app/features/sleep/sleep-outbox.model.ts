import type { SleepKind } from './sleep.model';

export type SleepOutboxType = 'start' | 'stop' | 'pause' | 'resume' | 'delete';

/** Дія із сном, записана на телефоні в момент натискання. */
export interface SleepOutboxAction {
  readonly id: string;
  readonly type: SleepOutboxType;
  /** Час події за годинником сервера (ISO). Саме він потрапляє в базу, а не час надсилання. */
  readonly at: string;
  readonly kind?: SleepKind;
  /** Який саме запис видалити: лише для `delete`. */
  readonly sessionId?: string;
  /** Коли сервер прийняв дію. Поки свіжий огляд старший за цей час, дія ще накладається на екран. */
  readonly sentAt?: number;
}

export interface SleepOutboxRequest {
  readonly method: 'POST' | 'DELETE';
  readonly path: string;
  readonly body?: Record<string, string>;
}
