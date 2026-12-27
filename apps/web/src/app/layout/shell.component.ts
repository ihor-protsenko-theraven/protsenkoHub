import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { APP_LOCALE } from '../core/configs/locale.config';
import { NavItem } from './nav-item.model';
import { NavIconComponent } from './nav-icon.component';
import { ThemeSwitch } from './theme-switch.component';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NavIconComponent, ThemeSwitch],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly moreOpen = signal(false);
  readonly today = capitalize(
    new Intl.DateTimeFormat(APP_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()),
  );
  readonly nav: readonly NavItem[] = [
    { path: '/app/home', label: 'Головна', icon: 'home' },
    { path: '/app/calendar', label: 'Календар', icon: 'calendar' },
    { path: '/app/shopping', label: 'Покупки', icon: 'shopping' },
    { path: '/app/children', label: 'Діти', icon: 'children' },
    { path: '/app/sleep', label: 'Сон', icon: 'sleep' },
    { path: '/app/outfit', label: 'Що вдягнути', icon: 'outfit' },
    { path: '/app/feeding', label: 'Прикорм', icon: 'feeding' },
    { path: '/app/measurements', label: 'Вимірювання', icon: 'measurements' },
    { path: '/app/contacts', label: 'Контакти', icon: 'contacts' },
    { path: '/app/family', label: 'Родина', icon: 'family' },
  ];
  /** Нижня панель на телефоні: «Сон» — найчастіша дія, тому стоїть у центрі. */
  private readonly mobilePaths = ['/app/home', '/app/calendar', '/app/sleep', '/app/shopping'];
  readonly primaryNav = this.mobilePaths.map((path) => this.nav.find((item) => item.path === path)!);
  readonly secondaryNav = this.nav.filter((item) => !this.mobilePaths.includes(item.path));
  readonly sleepPath = '/app/sleep';
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(APP_LOCALE) + text.slice(1);
}
