import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ToastComponent } from './toast.component';
import { ToastService } from './toast.service';
import { TOAST_CONFIG } from './toast.config';
import { apiErrorInterceptor, SILENT_API_ERROR } from './api-error.interceptor';

describe('global toast messages', () => {
  it('keeps background checks that report their own state out of the toasts', () => {
    TestBed.configureTestingModule({
      providers: [
        ToastService,
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const toasts = TestBed.inject(ToastService);
    const context = new HttpContext().set(SILENT_API_ERROR, true);

    TestBed.inject(HttpClient).get('/api/v1/children/sleep/status', { context }).subscribe({ error: () => undefined });
    http.expectOne('/api/v1/children/sleep/status').error(new ProgressEvent('error'));
    expect(toasts.messages()).toEqual([]);
    http.verify();
  });

  it('removes a stale connection error after the API responds again', () => {
    TestBed.configureTestingModule({
      providers: [
        ToastService,
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const toasts = TestBed.inject(ToastService);
    const requests = TestBed.inject(HttpClient);

    requests.get('/api/v1/children/sleep').subscribe({ error: () => undefined });
    http.expectOne('/api/v1/children/sleep').error(new ProgressEvent('error'));
    expect(toasts.messages()[0]?.text).toContain('Немає зв’язку із сервером');

    toasts.error('Інша помилка');
    requests.get('/api/v1/children/sleep').subscribe();
    http.expectOne('/api/v1/children/sleep').flush({});
    expect(toasts.messages().map((message) => message.text)).toEqual(['Інша помилка']);
    http.verify();
  });

  it('renders deduplicated API errors in the root toast host', () => {
    TestBed.configureTestingModule({
      imports: [ToastComponent],
      providers: [
        ToastService,
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const fixture = TestBed.createComponent(ToastComponent);
    const http = TestBed.inject(HttpTestingController);
    const client = TestBed.inject(ToastService);
    const requests = TestBed.inject(HttpClient);

    requests.post('/api/v1/sleep-reminders/subscribe', {}).subscribe({ error: () => undefined });
    http.expectOne('/api/v1/sleep-reminders/subscribe').flush(
      { message: 'Цей push-сервіс не підтримується.' },
      { status: 400, statusText: 'Bad Request' },
    );
    fixture.detectChanges();

    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Цей push-сервіс не підтримується.');
    client.error('Цей push-сервіс не підтримується.');
    expect(client.messages()).toHaveLength(1);
    (alert?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(client.messages()).toHaveLength(0);
    http.verify();
  });

  it('runs a removal after the undo window unless the person taps Скасувати', () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [ToastService] });
    const toasts = TestBed.inject(ToastService);
    const commitKept = vi.fn();
    const commitUndone = vi.fn();
    const restore = vi.fn();

    toasts.undo('Покупку видалено', commitKept);
    toasts.undo('Задачу видалено', commitUndone, restore);
    const undone = toasts.messages().find((message) => message.text === 'Задачу видалено')!;
    expect(undone.kind).toBe('undo');

    toasts.revert(undone.id);
    vi.advanceTimersByTime(TOAST_CONFIG.undoMs);
    expect(commitKept).toHaveBeenCalledOnce();
    expect(commitUndone).not.toHaveBeenCalled();
    expect(restore).toHaveBeenCalledOnce();
    expect(toasts.messages()).toEqual([]);
    vi.useRealTimers();
  });
});
