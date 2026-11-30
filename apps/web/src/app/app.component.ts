import { DOCUMENT, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterOutlet } from '@angular/router';
import { filter, fromEvent } from 'rxjs';
import { isNativeApp } from './core/configs/native-platform.config';
import { PWA_STARTUP } from './core/configs/pwa-startup.config';
import { AuthService } from './core/services/auth.service';
import { readHomeStartup } from './core/services/home-startup-cache';
import { ToastComponent } from './core/toast/toast.component';
import { HomeStartupPreview } from './features/home/home-startup-preview.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastComponent, HomeStartupPreview],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly initialUrl = inject(Location).path(true) || '/';
  private readonly document = inject(DOCUMENT);
  private readonly canReadPreview = !isNativeApp() && PWA_STARTUP.homePaths.some(
    (path) => path === (this.document.location.pathname.replace(/\/$/, '') || '/'),
  );
  private readonly cacheRevision = signal(0);
  protected readonly outletActive = signal(false);
  protected readonly startupFailed = this.auth.startupFailed;

  protected readonly cachedHome = resource({
    params: () => this.canReadPreview && !this.outletActive() && !this.auth.ready()
      ? this.cacheRevision()
      : undefined,
    loader: () => readHomeStartup(),
  });

  constructor() {
    if (!this.canReadPreview || !this.document.defaultView) return;
    fromEvent<StorageEvent>(this.document.defaultView, 'storage').pipe(
      filter(({ key }) => key === null || key === PWA_STARTUP.ownerStorageKey),
      takeUntilDestroyed(),
    ).subscribe(() => this.cacheRevision.update((revision) => revision + 1));
  }

  protected retryStartup(): void {
    void this.router.navigateByUrl(this.initialUrl);
  }
}
