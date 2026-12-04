import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { HomeChildSetup } from './home-child-setup.component';
import { HomeService } from './home.service';

function render(profile: { babyName: string; birthDate: string | null }) {
  const saveChild = vi.fn(() => of({ id: 'child' }));
  const value = signal({ sleep: { profile } });
  TestBed.configureTestingModule({
    imports: [HomeChildSetup],
    providers: [{ provide: HomeService, useValue: { saveChild, snapshot: { hasValue: () => true, value } } }],
  });
  const fixture = TestBed.createComponent(HomeChildSetup);
  fixture.detectChanges();
  return { fixture, saveChild, host: fixture.nativeElement as HTMLElement };
}

describe('HomeChildSetup', () => {
  it('asks once for the child and saves name and birth date', async () => {
    const { fixture, saveChild, host } = render({ babyName: 'Дитина', birthDate: null });
    const [name, birth] = Array.from(host.querySelectorAll('input'));
    expect(name.value).toBe('');
    name.value = 'Соломія'; name.dispatchEvent(new Event('input'));
    birth.value = '2026-06-01'; birth.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveChild).toHaveBeenCalledWith({ name: 'Соломія', birthDate: '2026-06-01' });
  });

  it('stays hidden once the birth date is known', () => {
    const { host } = render({ babyName: 'Соломія', birthDate: '2026-06-01' });
    expect(host.querySelector('.child-setup')).toBeNull();
  });
});
