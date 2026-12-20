export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'briefready_theme_v1';

const THEME_META_COLOR: Record<ThemeMode, string> = {
  light: '#fdfcfc',
  dark: '#0b0b0a',
};

export function readSavedTheme(): ThemeMode | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
  } catch {
    // Ignore storage errors.
  }
  return null;
}

export function getSystemTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia) {
    if (window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  }
  return 'dark';
}

export function getInitialTheme(): ThemeMode {
  return readSavedTheme() ?? getSystemTheme();
}

export function applyTheme(theme: ThemeMode, options?: { animate?: boolean; persist?: boolean }): void {
  const root = document.documentElement;
  const shouldAnimate =
    Boolean(options?.animate) &&
    !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  if (shouldAnimate) {
    root.classList.add('theme-transition');
  }

  root.setAttribute('data-theme', theme);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_META_COLOR[theme]);
  }

  if (options?.persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors.
    }
  }

  if (shouldAnimate) {
    window.setTimeout(() => {
      root.classList.remove('theme-transition');
    }, 300);
  }
}
