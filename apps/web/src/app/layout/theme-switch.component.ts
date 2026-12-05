import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { THEME } from '../core/configs/theme.config';
import { ThemeService } from '../core/services/theme.service';

@Component({
  selector: 'app-theme-switch',
  template: `
    <div class="kind-toggle theme-switch" role="group" aria-label="Тема оформлення">
      @for (option of options; track option.value) {
        <button type="button" [attr.aria-pressed]="theme.mode() === option.value" (click)="theme.set(option.value)">
          {{ option.label }}
        </button>
      }
    </div>
  `,
  styles: `
    /* У бічній панелі перемикач і картка користувача притиснуті донизу. */
    :host { display: block; margin: auto 0 .5rem; }
    .theme-switch button { padding: 0 .5rem; font-size: .82rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeSwitch {
  readonly theme = inject(ThemeService);
  readonly options = THEME.options;
}
