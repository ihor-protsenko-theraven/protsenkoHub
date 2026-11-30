import { computed, DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { defer, finalize, firstValueFrom, from, map, Observable, of, retry, shareReplay, Subscription, switchMap, take, tap, throwError, timeout, timer } from 'rxjs';
import { SwPush } from '@angular/service-worker';
import { App } from '@capacitor/app';
import { API_BASE_URL } from '../configs/api.config';
import { MOBILE_AUTH } from '../configs/mobile-auth.config';
import { isNativeApp } from '../configs/native-platform.config';
import { nativeDeepLinkRoute } from '../configs/native-deep-link';
import { MOBILE_API_ORIGIN_TOKEN, mobileApiUrl } from '../configs/mobile-api.config';
import { readPushSubscription } from '../push-subscription';
import { PWA_STARTUP } from '../configs/pwa-startup.config';
import { AuthUser, RegisterModel } from '../models/auth.model';
import { MobileAuthResponse } from '../models/mobile-auth.model';
import { clearApiCache } from './api-cache.interceptor';
import { NATIVE_REFRESH_TOKEN_STORE } from './native-refresh-token';
import { SLEEP_WIDGET_BRIDGE } from '../../features/sleep/sleep-widget-bridge';
import { readPwaProfile, samePwaOwner, savePwaProfile } from './pwa-snapshot.store';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly rawHttp = new HttpClient(inject(HttpBackend));
  private readonly router = inject(Router);
  private readonly push = inject(SwPush);
  private readonly mobileApiOrigin = inject(MOBILE_API_ORIGIN_TOKEN);
  private readonly nativeRefreshTokens = inject(NATIVE_REFRESH_TOKEN_STORE);
  private readonly widget = inject(SLEEP_WIDGET_BRIDGE);
  private readonly destroyRef = inject(DestroyRef);
  private accessToken: string | null = null;
  private accessExpiresAt = 0;
  private refreshPromise: Promise<MobileAuthResponse | null> | null = null;
  private refreshTokenMutation: Promise<void> = Promise.resolve();
  private sessionVersion = 0;
  private nativeLoggingOut = false;
  private postLoginRoute: '/app/sleep' | null = null;
  private webBootstrap?: Observable<{ user: AuthUser }>;
  private backgroundCheck?: Subscription;
  readonly user = signal<AuthUser | null>(null);
  readonly ready = signal(false);
  readonly startupFailed = signal(false);
  private readonly online = signal(typeof navigator === 'undefined' || navigator.onLine);
  readonly readOnly = computed(() => !isNativeApp() && !!this.user() && (!this.ready() || !this.online()));
  readonly verifiedUser$ = toObservable(computed(() => this.ready() && this.online() ? this.user() : undefined));

  constructor() {
    if (isNativeApp()) {
      void App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;
        if (this.user()) void this.syncNativeWidget();
        else if (this.ready()) void this.restoreNativeSession();
      }).catch(() => undefined);
      void App.addListener('appUrlOpen', ({ url }) => this.openNativeLink(url)).catch(() => undefined);
      void App.getLaunchUrl().then((launch) => {
        if (launch?.url) this.openNativeLink(launch.url);
      }).catch(() => undefined);
      const onOnline = () => {
        if (this.ready() && !this.user()) void this.restoreNativeSession();
      };
      window.addEventListener('online', onOnline);
      this.destroyRef.onDestroy(() => window.removeEventListener('online', onOnline));
    } else {
      const onConnectivityChange = () => {
        this.online.set(navigator.onLine);
        if (navigator.onLine && this.user() && !this.ready()) this.revalidateWebSession();
      };
      const onStorageChange = (event: StorageEvent) => {
        if ((event.key === null || event.key === PWA_STARTUP.ownerStorageKey) && this.user() &&
            event.oldValue !== event.newValue) this.leaveWebSession();
      };
      window.addEventListener('online', onConnectivityChange);
      window.addEventListener('offline', onConnectivityChange);
      window.addEventListener('storage', onStorageChange);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('online', onConnectivityChange);
        window.removeEventListener('offline', onConnectivityChange);
        window.removeEventListener('storage', onStorageChange);
      });
    }
  }

  private openNativeLink(rawUrl: string): void {
    const route = nativeDeepLinkRoute(rawUrl);
    if (!route) return;
    this.postLoginRoute = this.user() ? null : route;
    if (this.router.url !== route) void this.router.navigateByUrl(route);
  }

  consumePostLoginRoute(): string {
    const route = this.postLoginRoute ?? '/app/home';
    this.postLoginRoute = null;
    return route;
  }

  restoreForNavigation(): Observable<{ user: AuthUser }> {
    if (isNativeApp()) return this.bootstrap();
    return defer(() => from(this.user() ? Promise.resolve(this.user()) : readPwaProfile())).pipe(
      switchMap((cached) => {
        if (this.ready()) {
          const user = this.user();
          return user ? of({ user }) : throwError(() => new HttpErrorResponse({ status: 401 }));
        }
        if (!cached) return this.bootstrap();
        this.user.set(cached);
        this.revalidateWebSession();
        return of({ user: cached });
      }),
    );
  }

  revalidateWebSession(): void {
    if (this.backgroundCheck && !this.backgroundCheck.closed) return;
    this.backgroundCheck = this.bootstrap().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: () => {
        if (this.ready() && !this.user()) void this.router.navigateByUrl('/login');
      },
    });
  }

  bootstrap(): Observable<{ user: AuthUser }> {
    if (isNativeApp()) {
      return defer(() => from(this.refreshMobileSession())).pipe(
        map((response) => {
          if (!response) throw new Error('Мобільна сесія відсутня.');
          return { user: response.user };
        }),
        tap({
          next: ({ user }) => {
            this.user.set(user);
            this.ready.set(true);
            this.postLoginRoute = null;
            void this.syncNativeWidget();
          },
          error: () => {
            this.user.set(null);
            this.ready.set(true);
          },
        }),
      );
    }
    if (this.webBootstrap) return this.webBootstrap;
    this.startupFailed.set(false);
    this.webBootstrap = this.rawHttp
      .get<{ user: AuthUser }>(`${API_BASE_URL}/auth/me`, {
        withCredentials: true,
        timeout: PWA_STARTUP.sessionRequestTimeoutMs,
      })
      .pipe(
        retry({
          count: PWA_STARTUP.sessionRetryDelaysMs.length,
          delay: (error: unknown, attempt) => {
            const temporary = error instanceof HttpErrorResponse &&
              (error.status === 0 || error.status >= 500);
            if (!temporary || !navigator.onLine) return throwError(() => error);
            return timer(PWA_STARTUP.sessionRetryDelaysMs[attempt - 1]);
          },
        }),
        timeout({ first: PWA_STARTUP.sessionStartupTimeoutMs }),
        tap({
          next: ({ user }) => {
            if (this.user() && !this.ready() && !samePwaOwner(this.user(), user)) {
              // Dispose all resource instances initialized for the previous family.
              this.user.set(null);
              clearApiCache();
              void savePwaProfile(user).finally(() => window.location.reload());
              return;
            }
            this.setUser(user);
          },
          error: (error: unknown) => {
            if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
              this.clearWebSession();
            } else {
              this.startupFailed.set(true);
            }
          },
        }),
        finalize(() => { this.webBootstrap = undefined; }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
    return this.webBootstrap;
  }

  clearWebSession(): void {
    void savePwaProfile(null);
    clearApiCache();
    this.user.set(null);
    this.ready.set(true);
    this.startupFailed.set(false);
  }

  private leaveWebSession(): void {
    this.backgroundCheck?.unsubscribe();
    clearApiCache();
    this.user.set(null);
    this.ready.set(true);
    this.startupFailed.set(false);
    void this.router.navigateByUrl('/login');
  }

  login(email: string, password: string): Observable<{ user: AuthUser }> {
    if (isNativeApp()) {
      return this.mobileLoginOrRegister(`${API_BASE_URL}/auth/mobile/login`, { email, password });
    }
    return this.http
      .post<{ user: AuthUser }>(
        `${API_BASE_URL}/auth/login`,
        { email, password },
        { withCredentials: true },
      )
      .pipe(tap(({ user }) => this.setUser(user)));
  }

  register(payload: RegisterModel): Observable<{ user: AuthUser }> {
    if (isNativeApp()) {
      return this.mobileLoginOrRegister(`${API_BASE_URL}/auth/mobile/register`, payload);
    }
    return this.http
      .post<{ user: AuthUser }>(`${API_BASE_URL}/auth/register`, payload, {
        withCredentials: true,
      })
      .pipe(tap(({ user }) => this.setUser(user)));
  }

  setUser(user: AuthUser): void {
    const previous = this.user();
    const householdChanged = previous?.householdId !== user.householdId;
    if (householdChanged || previous?.userId !== user.userId) clearApiCache();
    this.user.set(user);
    this.ready.set(true);
    if (!isNativeApp()) void savePwaProfile(user);
    if (isNativeApp()) {
      if (householdChanged) {
        void this.widget.clear().catch(() => undefined).then(() => this.syncNativeWidget());
      } else {
        void this.syncNativeWidget();
      }
    }
  }

  refreshNativeWidget(): Promise<void> {
    return this.syncNativeWidget();
  }

  registerMobileInvitation(token: string, payload: { displayName: string; password: string }): Observable<{ user: AuthUser }> {
    return this.mobileLoginOrRegister(
      `${API_BASE_URL}/auth/mobile/invitations/${encodeURIComponent(token)}/register`,
      payload,
    );
  }

  async nativeAccessToken(): Promise<string | null> {
    if (!isNativeApp() || this.nativeLoggingOut) return null;
    if (this.accessToken && Date.now() < this.accessExpiresAt - MOBILE_AUTH.accessExpiryMarginMs) {
      return this.accessToken;
    }
    const response = await this.refreshMobileSession();
    return response?.accessToken ?? null;
  }

  async nativeRefreshAfterUnauthorized(usedToken: string): Promise<string | null> {
    if (!isNativeApp() || this.nativeLoggingOut) return null;
    if (this.accessToken && this.accessToken !== usedToken) return this.accessToken;
    const response = await this.refreshMobileSession();
    return response?.accessToken ?? null;
  }

  logout(): void {
    clearApiCache();
    if (isNativeApp()) {
      void this.logoutNative();
      return;
    }
    this.backgroundCheck?.unsubscribe();
    this.clearWebSession();
    void this.logoutAndClearPush();
  }

  private mobileLoginOrRegister(path: string, payload: unknown): Observable<{ user: AuthUser }> {
    return this.http.post<MobileAuthResponse>(path, payload).pipe(
      switchMap((response) => from(this.acceptMobileSession(response))),
      map(({ user }) => ({ user })),
    );
  }

  private async acceptMobileSession(response: MobileAuthResponse): Promise<MobileAuthResponse> {
    const version = ++this.sessionVersion;
    let previousRefreshToken: string | null = null;
    try {
      this.widget.setActionCredential(null);
      await this.widget.clear().catch(() => undefined);
      previousRefreshToken = await this.nativeRefreshTokens.read();
      if (version !== this.sessionVersion || this.nativeLoggingOut) throw new Error('Мобільний вхід скасовано.');
      await this.mutateRefreshToken(() => this.nativeRefreshTokens.write(response.refreshToken));
      if (version !== this.sessionVersion || this.nativeLoggingOut) throw new Error('Мобільний вхід скасовано.');
    } catch (error) {
      await this.revokeMobileSession(response.refreshToken);
      throw error;
    }
    this.accessToken = response.accessToken;
    this.accessExpiresAt = Date.parse(response.accessExpiresAt);
    this.widget.setActionCredential(response.actionCredential);
    this.user.set(response.user);
    this.ready.set(true);
    if (previousRefreshToken && previousRefreshToken !== response.refreshToken) {
      void this.revokeMobileSession(previousRefreshToken);
    }
    void this.syncNativeWidget();
    return response;
  }

  private refreshMobileSession(): Promise<MobileAuthResponse | null> {
    this.refreshPromise ??= this.performMobileRefresh().finally(() => { this.refreshPromise = null; });
    return this.refreshPromise;
  }

  private async performMobileRefresh(): Promise<MobileAuthResponse | null> {
    const version = this.sessionVersion;
    if (this.nativeLoggingOut) return null;
    const refreshToken = await this.nativeRefreshTokens.read();
    if (version !== this.sessionVersion || this.nativeLoggingOut) return null;
    if (!refreshToken) {
      await this.widget.clear().catch(() => undefined);
      return null;
    }
    try {
      const response = await firstValueFrom(this.rawHttp.post<MobileAuthResponse>(
        mobileApiUrl(`${API_BASE_URL}/auth/mobile/refresh`, this.mobileApiOrigin),
        { refreshToken },
      ));
      if (version !== this.sessionVersion || this.nativeLoggingOut) {
        await this.revokeMobileSession(response.refreshToken);
        return null;
      }
      try {
        await this.mutateRefreshToken(() => this.nativeRefreshTokens.write(response.refreshToken));
      } catch (error) {
        await this.revokeMobileSession(response.refreshToken);
        if (version === this.sessionVersion && !this.nativeLoggingOut) await this.invalidateNativeSession();
        throw error;
      }
      if (version !== this.sessionVersion || this.nativeLoggingOut) {
        await this.revokeMobileSession(response.refreshToken);
        return null;
      }
      this.accessToken = response.accessToken;
      this.accessExpiresAt = Date.parse(response.accessExpiresAt);
      this.widget.setActionCredential(response.actionCredential);
      this.user.set(response.user);
      this.ready.set(true);
      return response;
    } catch (error) {
      if (version === this.sessionVersion && error instanceof HttpErrorResponse && error.status === 401) {
        await this.invalidateNativeSession();
      }
      throw error;
    }
  }

  private async invalidateNativeSession(): Promise<void> {
    this.sessionVersion += 1;
    this.accessToken = null;
    this.accessExpiresAt = 0;
    this.widget.setActionCredential(null);
    this.user.set(null);
    this.ready.set(true);
    await Promise.allSettled([
      this.mutateRefreshToken(() => this.nativeRefreshTokens.clear()),
      this.widget.clear(),
    ]);
  }

  private async logoutNative(): Promise<void> {
    if (this.nativeLoggingOut) return;
    this.nativeLoggingOut = true;
    this.sessionVersion += 1;
    this.accessToken = null;
    this.accessExpiresAt = 0;
    this.widget.setActionCredential(null);
    this.user.set(null);
    this.ready.set(true);
    const pendingRefresh = this.refreshPromise;
    try {
      const refreshToken = await this.nativeRefreshTokens.read().catch(() => null);
      await this.invalidateNativeSession();
      await this.waitForPendingRefresh(pendingRefresh);
      if (refreshToken) await this.revokeMobileSession(refreshToken);
    } finally {
      this.nativeLoggingOut = false;
      void this.router.navigateByUrl('/login');
    }
  }

  private async waitForPendingRefresh(pending: Promise<MobileAuthResponse | null> | null): Promise<void> {
    if (!pending) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        pending.then(() => undefined, () => undefined),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, MOBILE_AUTH.revokeTimeoutMs); }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private mutateRefreshToken(action: () => Promise<void>): Promise<void> {
    const mutation = this.refreshTokenMutation.then(action, action);
    this.refreshTokenMutation = mutation.catch(() => undefined);
    return mutation;
  }

  private async revokeMobileSession(refreshToken: string): Promise<void> {
    try {
      await firstValueFrom(this.rawHttp.post(
        mobileApiUrl(`${API_BASE_URL}/auth/mobile/logout`, this.mobileApiOrigin),
        { refreshToken },
      ).pipe(timeout(MOBILE_AUTH.revokeTimeoutMs)));
    } catch {
      // Local credentials are removed even when the server is temporarily unreachable.
    }
  }

  private async syncNativeWidget(): Promise<void> {
    const user = this.user();
    if (!user) return;
    const version = this.sessionVersion;
    try {
      await this.widget.refresh(this.http, () =>
        version === this.sessionVersion &&
        !this.nativeLoggingOut &&
        this.user()?.userId === user.userId &&
        this.user()?.householdId === user.householdId,
      );
    } catch {
      // A widget refresh must not invalidate an otherwise healthy login.
    }
  }

  private async restoreNativeSession(): Promise<void> {
    if (this.nativeLoggingOut || this.user()) return;
    const version = this.sessionVersion;
    try {
      const response = await this.refreshMobileSession();
      if (!response || version !== this.sessionVersion || this.nativeLoggingOut) return;
      void this.syncNativeWidget();
      if (this.router.url === '/login') {
        void this.router.navigateByUrl(this.consumePostLoginRoute());
      }
    } catch {
      // A retained refresh token can be retried when the connection returns.
    }
  }

  private async logoutAndClearPush(): Promise<void> {
    if (this.push.isEnabled) {
      try {
        let subscription: PushSubscription | null = null;
        try {
          subscription = await firstValueFrom(this.push.subscription.pipe(take(1), timeout(3000)));
        } catch {
          subscription = null;
        }
        subscription ??= await readPushSubscription();
        if (subscription) {
          await Promise.allSettled([
            firstValueFrom(this.http.post(
              `${API_BASE_URL}/sleep-reminders/unsubscribe`,
              { endpoint: subscription.endpoint },
              { withCredentials: true },
            ).pipe(timeout(3000))),
            this.push.unsubscribe(),
          ]);
        }
      } catch {
        // Logout still completes if push permissions or network are unavailable.
      }
    }
    this.http
      .post(`${API_BASE_URL}/auth/logout`, {}, { withCredentials: true })
      .subscribe({
        next: () => {
          this.user.set(null);
          void this.router.navigateByUrl('/login');
        },
        error: () => {
          this.user.set(null);
          void this.router.navigateByUrl('/login');
        },
      });
  }
}
