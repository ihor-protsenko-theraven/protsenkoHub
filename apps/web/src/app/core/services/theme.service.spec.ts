import { TestBed } from '@angular/core/testing';
import { THEME } from '../configs/theme.config';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('forces a theme on this phone and returns to the system one', () => {
    const theme = TestBed.inject(ThemeService);
    expect(theme.mode()).toBe('system');

    theme.set('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME.storageKey)).toBe('dark');

    theme.set('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME.storageKey)).toBeNull();
  });

  it('restores the saved choice on start', () => {
    localStorage.setItem(THEME.storageKey, 'light');
    const theme = TestBed.inject(ThemeService);
    expect(theme.mode()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
