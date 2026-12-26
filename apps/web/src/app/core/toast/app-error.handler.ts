import { ErrorHandler, Injectable, inject } from '@angular/core';
import { AppUpdateService } from '../services/app-update.service';
import { ToastService } from './toast.service';

@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly toasts = inject(ToastService);
  private readonly appUpdate = inject(AppUpdateService);
  private readonly defaultHandler = new ErrorHandler();

  handleError(error: unknown): void {
    this.defaultHandler.handleError(error);
    // Стара версія застосунку просить файл, якого вже немає: перезавантажуємо замість порожнього екрана.
    if (this.appUpdate.recoverFromChunkError(error)) return;
    this.toasts.error('Сталася неочікувана помилка. Оновіть сторінку та спробуйте ще раз.');
  }
}
