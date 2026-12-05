import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TOAST_CONFIG } from './toast.config';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast',
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastComponent {
  readonly toasts = inject(ToastService);
  readonly undoLabel = TOAST_CONFIG.undoLabel;
}
