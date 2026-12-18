import { Injectable, effect, signal } from '@angular/core';

export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'profiles.theme';

/** Light / dark / system theme, dark by default like the phone app. Saved in the browser. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly mode = signal<ThemeMode>((localStorage.getItem(KEY) as ThemeMode | null) ?? 'dark');

  constructor() {
    effect(() => {
      const mode = this.mode();
      localStorage.setItem(KEY, mode);
      // the Material theme follows the CSS color-scheme (see styles.scss)
      document.documentElement.style.colorScheme = mode === 'system' ? 'light dark' : mode;
    });
  }

  toggle(): void {
    const dark =
      this.mode() === 'dark' || (this.mode() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    this.mode.set(dark ? 'light' : 'dark');
  }
}
