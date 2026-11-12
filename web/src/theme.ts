export type Mode = 'system' | 'light' | 'dark';
export const ACCENTS = ['indigo', 'teal', 'rose', 'amber', 'green', 'slate'] as const;
export type Accent = (typeof ACCENTS)[number];
export interface Theme { mode: Mode; accent: Accent }

const KEY = 'spliter.theme';
const DEFAULT: Theme = { mode: 'system', accent: 'indigo' };
const BAR: Record<Accent, [string, string]> = {
  indigo: ['#4f46e5', '#11111a'], teal: ['#0f766e', '#11111a'], rose: ['#be123c', '#11111a'],
  amber: ['#b45309', '#11111a'], green: ['#15803d', '#11111a'], slate: ['#475569', '#11111a'],
};

export function loadTheme(): Theme {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      mode: ['system', 'light', 'dark'].includes(t.mode) ? t.mode : DEFAULT.mode,
      accent: (ACCENTS as readonly string[]).includes(t.accent) ? t.accent : DEFAULT.accent,
    };
  } catch { return DEFAULT; }
}

export function applyTheme(t: Theme): void {
  const root = document.documentElement;
  if (t.mode === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t.mode);
  root.setAttribute('data-accent', t.accent);
  const dark = t.mode === 'dark' || (t.mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? BAR[t.accent][1] : BAR[t.accent][0]);
}

export function saveTheme(t: Theme): void {
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage unavailable */ }
  applyTheme(t);
}
