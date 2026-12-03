import { HttpErrorResponse, HttpHeaders, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, concat, EMPTY, filter, from, of, switchMap, take, tap, throwError } from 'rxjs';
import { API_BASE_URL } from '../configs/api.config';
import { isNativeApp } from '../configs/native-platform.config';
import { PWA_STARTUP } from '../configs/pwa-startup.config';
import { AuthService } from './auth.service';
import { readPwaData, samePwaOwner, writePwaData } from './pwa-snapshot.store';

export const pwaSnapshotInterceptor: HttpInterceptorFn = (request, next) => {
  if (isNativeApp() || !request.url.startsWith(API_BASE_URL + '/')) return next(request);
  const auth = inject(AuthService);
  if (request.method !== 'GET') {
    if (!auth.readOnly()) return next(request);
    return throwError(() => new HttpErrorResponse({
      status: 409,
      error: { message: 'Зміни стануть доступні після підключення до сервера.' },
    }));
  }

  const path = request.url.slice(API_BASE_URL.length);
  const owner = auth.user();
  if (!owner || !PWA_STARTUP.snapshotPaths.some((allowed) => allowed === path)) return next(request);

  const url = request.urlWithParams;
  return from(readPwaData(path, url, owner)).pipe(switchMap((saved) => {
    const refresh = auth.verifiedUser$.pipe(
      filter((user) => user !== undefined),
      take(1),
      switchMap((user) => {
        if (!samePwaOwner(user, owner)) return EMPTY;
        return next(request).pipe(
          filter(() => samePwaOwner(auth.user(), owner)),
          tap((response) => {
            if (response instanceof HttpResponse && response.body !== null) {
              // The family settings are useful offline. Pending invitations are short-lived.
              const body = path === '/auth/family' && typeof response.body === 'object'
                ? { ...response.body, invitations: [] }
                : response.body;
              void writePwaData(path, url, owner, body);
            }
          }),
          catchError((error: unknown) => {
            const unavailable = error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
            return saved && unavailable ? EMPTY : throwError(() => error);
          }),
        );
      }),
    );

    if (!saved) return refresh;
    const headers = new HttpHeaders({ [PWA_STARTUP.snapshotHeader]: new Date(saved.savedAt).toISOString() });
    return concat(of(new HttpResponse({ body: saved.body, url, headers })), refresh);
  }));
};
