import type { SleepKind } from '@prisma/client';

export type HouseholdPushEvent =
  | {
      readonly type: 'sleep-started';
      readonly sessionId: string;
      readonly kind: SleepKind;
    }
  | {
      readonly type: 'sleep-stopped';
      readonly sessionId: string;
    }
  | {
      readonly type: 'task-completed';
      readonly taskId: string;
      readonly title: string;
    };

export interface HouseholdPushNotification {
  readonly title: string;
  readonly body: string;
  readonly tag: string;
  readonly url: string;
}
