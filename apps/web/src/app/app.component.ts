import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { PWA_STARTUP } from './core/configs/pwa-startup.config';
import { AppUpdateService } from './core/services/app-update.service';
import { AuthService } from './core/services/auth.service';
import { ToastComponent } from './core/toast/toast.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly initialUrl = inject(Location).path(true) || '/';
  protected readonly outletActive = signal(false);
  protected readonly startupFailed = this.auth.startupFailed;
  protected readonly slowStart = signal(false);
  protected readonly copy = PWA_STARTUP.copy;

  constructor() {
    inject(AppUpdateService).start(() => !this.outletActive());
    const timer = setTimeout(() => this.slowStart.set(true), PWA_STARTUP.slowStartHintMs);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  protected retryStartup(): void {
    void this.router.navigateByUrl(this.initialUrl);
  }
}
