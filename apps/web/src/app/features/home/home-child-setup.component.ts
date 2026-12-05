import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { finalize } from 'rxjs';
import type { ChildProfileForm } from '../family/family.model';
import { HOME_CHILD_PLACEHOLDER_NAME } from './home.config';
import { HomeService } from './home.service';

/**
 * Одноразове знайомство з дитиною: ім'я й дата народження потрібні плану сну, прикорму
 * й порадам щодо одягу. Картка зникає, щойно дата збережена.
 */
@Component({
  selector: 'app-home-child-setup',
  imports: [FormField],
  templateUrl: './home-child-setup.component.html',
  styleUrl: './home-child-setup.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeChildSetup {
  private readonly home = inject(HomeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly profile = computed(() => this.home.snapshot.hasValue() ? this.home.snapshot.value().sleep.profile : null);

  readonly visible = computed(() => !!this.profile() && !this.profile()?.birthDate);
  readonly today = new Date().toISOString().slice(0, 10);
  readonly model = linkedSignal<ChildProfileForm>(() => {
    const name = this.profile()?.babyName ?? '';
    return { name: name === HOME_CHILD_PLACEHOLDER_NAME ? '' : name, birthDate: '', sex: '' };
  });
  readonly childForm = form(this.model, (path) => {
    required(path.name);
    maxLength(path.name, 60);
    required(path.birthDate);
  });
  readonly busy = signal(false);
  readonly error = signal('');

  save(): void {
    if (this.busy()) return;
    if (!this.childForm().valid()) {
      this.error.set('Вкажіть ім’я та дату народження.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const value = this.model();
    this.home.saveChild({ name: value.name.trim(), birthDate: value.birthDate, ...(value.sex ? { sex: value.sex } : {}) })
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => this.error.set('Не вдалося зберегти. Перевірте з’єднання й спробуйте ще раз.') });
  }
}
