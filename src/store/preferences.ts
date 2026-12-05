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
export type Accent = 'indigo' | 'teal' | 'rose' | 'amber' | 'green' | 'slate' | 'blue' | 'sky' | 'cyan' | 'purple' | 'fuchsia' | 'pink' | 'red' | 'orange' | 'brown' | 'emerald' | 'lime' | 'olive' | 'yellow' | 'coral' | 'crimson' | 'magenta' | 'violet' | 'navy' | 'ocean' | 'mint' | 'maroon' | 'gold' | 'charcoal' | 'custom';

const THEME_KEY = 'spliter.theme';
const ACCENT_KEY = 'spliter.accent';
const CUSTOM_KEY = 'spliter.accentCustom';

export function normalizeHex(input: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

export function getStoredCustomAccent(): string {
  if (typeof localStorage === 'undefined') return '#4f46e5';
  return normalizeHex(localStorage.getItem(CUSTOM_KEY) ?? '') ?? '#4f46e5';
}

function readableForeground(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return lum > 0.4 ? '#111827' : '#ffffff';
}

export function getStoredTheme(): ThemeMode {
  if (typeof localStorage === 'undefined') return 'system';
  const raw = localStorage.getItem(THEME_KEY);
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

export function getStoredAccent(): Accent {
  if (typeof localStorage === 'undefined') return 'indigo';
  const raw = localStorage.getItem(ACCENT_KEY);
  const valid: Accent[] = ['indigo', 'teal', 'rose', 'amber', 'green', 'slate', 'blue', 'sky', 'cyan', 'purple', 'fuchsia', 'pink', 'red', 'orange', 'brown', 'emerald', 'lime', 'olive', 'yellow', 'coral', 'crimson', 'magenta', 'violet', 'navy', 'ocean', 'mint', 'maroon', 'gold', 'charcoal', 'custom'];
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
  const style = document.documentElement.style;
  if (accent === 'custom') {
    const hex = getStoredCustomAccent();
    style.setProperty('--color-accent', hex);
    style.setProperty('--color-accent-fg', readableForeground(hex));
  } else {
    style.removeProperty('--color-accent');
    style.removeProperty('--color-accent-fg');
  }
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

export function setCustomAccent(hex: string): void {
  localStorage.setItem(CUSTOM_KEY, hex);
  setAccent('custom');
}
