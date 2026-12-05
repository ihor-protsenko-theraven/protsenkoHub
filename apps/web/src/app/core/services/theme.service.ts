import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { THEME, type ThemeMode } from '../configs/theme.config';

/**
 * Тема на цьому телефоні: як у системі, завжди світла або завжди темна.
 * Глобальний, бо перемикач живе в оболонці, а тема діє на весь документ.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly mode = signal<ThemeMode>(readStoredMode());

  constructor() {
    this.apply(this.mode());
  }

  set(mode: ThemeMode): void {
    this.mode.set(mode);
    try {
      if (mode === 'system') localStorage.removeItem(THEME.storageKey);
      else localStorage.setItem(THEME.storageKey, mode);
    } catch {
      // Без сховища вибір діє до закриття застосунку.
    }
    this.apply(mode);
  }

  private apply(mode: ThemeMode): void {
    const root = this.document.documentElement;
    if (mode === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', mode);
    // Рядок стану телефона: примусова тема перекриває обидва системні варіанти.
    const metas = this.document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    metas.forEach((meta) => {
      const scheme = meta.media.includes('dark') ? 'dark' : 'light';
      meta.content = THEME.barColors[mode === 'system' ? scheme : mode];
    });
  }
}

function readStoredMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME.storageKey);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}
