/**
 * Local theme/accent preference store.
 *
 * Only tiny pre-paint preferences are kept in localStorage, per
 * AGENT_BUILD_SPEC.md §3.4: "Use localStorage only for tiny pre-paint
 * preferences such as theme/accent if necessary."
 *
 * The same keys are read synchronously by the inline script in index.html
 * before first paint to avoid a flash of incorrect theme.
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type Accent = 'indigo' | 'teal' | 'rose' | 'amber' | 'green' | 'slate';

const THEME_KEY = 'spliter.theme';
const ACCENT_KEY = 'spliter.accent';

export function getStoredTheme(): ThemeMode {
  if (typeof localStorage === 'undefined') return 'system';
  const raw = localStorage.getItem(THEME_KEY);
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

export function getStoredAccent(): Accent {
  if (typeof localStorage === 'undefined') return 'indigo';
  const raw = localStorage.getItem(ACCENT_KEY);
  const valid: Accent[] = ['indigo', 'teal', 'rose', 'amber', 'green', 'slate'];
  return (valid as string[]).includes(raw ?? '') ? (raw as Accent) : 'indigo';
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    const prefersDark =
      typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
  }
  return mode;
}

export function applyTheme(mode: ThemeMode, accent: Accent): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolveTheme(mode);
  document.documentElement.dataset.accent = accent;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim();
    if (bg) meta.setAttribute('content', bg);
  }
}

export function setTheme(mode: ThemeMode): void {
  localStorage.setItem(THEME_KEY, mode);
  applyTheme(mode, getStoredAccent());
}

export function setAccent(accent: Accent): void {
  localStorage.setItem(ACCENT_KEY, accent);
  applyTheme(getStoredTheme(), accent);
}
