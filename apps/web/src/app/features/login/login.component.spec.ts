import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { LoginComponent } from './login.component';

async function render(registrationOpen: boolean) {
  TestBed.configureTestingModule({
    imports: [LoginComponent],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { login: () => of(null), register: () => of(null), consumePostLoginRoute: () => '/app/home' } },
    ],
  });
  const fixture = TestBed.createComponent(LoginComponent);
  fixture.detectChanges();
  TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/config').flush({ registrationOpen });
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('LoginComponent', () => {
  it('switches accessible login and registration tabs', async () => {
    const fixture = await render(true);
    const host = fixture.nativeElement as HTMLElement;
    const tabs = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(tabs).toHaveLength(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('input[autocomplete="current-password"]')).not.toBeNull();

    tabs[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('input[autocomplete="new-password"]')).not.toBeNull();
  });

  it('hides registration when the server does not accept new families', async () => {
    const fixture = await render(false);
    const tabs = (fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]');
    expect(tabs).toHaveLength(1);
  });
});
