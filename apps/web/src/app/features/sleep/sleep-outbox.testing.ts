import { signal, type Provider } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/toast/toast.service';
import type { SleepOutboxAction } from './sleep-outbox.model';
import { SleepOutboxService } from './sleep-outbox.service';

/** Порожня черга сну, користувач і повідомлення для тестів сторінок, яким черга не потрібна. */
export function sleepOutboxTestProviders(): Provider[] {
  const actions = signal<readonly SleepOutboxAction[]>([]);
  return [
    {
      provide: SleepOutboxService,
      useValue: {
        actions,
        pending: actions,
        synced: signal(0),
        notice: signal(''),
        error: signal(''),
        record: () => undefined,
        dismissMessages: () => undefined,
      },
    },
    { provide: AuthService, useValue: { user: signal(null), readOnly: signal(false) } },
    ToastService,
  ];
}
