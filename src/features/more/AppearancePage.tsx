import { useState } from 'react';
import { getStoredAccent, getStoredTheme, setAccent, setTheme, type Accent, type ThemeMode } from '@/store/preferences';

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];
const ACCENTS: Accent[] = ['indigo', 'teal', 'rose', 'amber', 'green', 'slate'];

export default function AppearancePage() {
  const [theme, setThemeState] = useState(getStoredTheme());
  const [accent, setAccentState] = useState(getStoredAccent());
  return (
    <main className="settings-page settings-page--flow">
      <h1>Appearance</h1>
      <section className="form-card">
      <h2 className="form-card__title">Theme</h2>
      <div className="chip-row" role="group" aria-label="Theme">
        {THEMES.map((t) => (
          <button type="button" className="chip" key={t.value} aria-pressed={theme === t.value} onClick={() => { setTheme(t.value); setThemeState(t.value); }}>{t.label}</button>
        ))}
      </div>
      </section>
      <section className="form-card">
      <h2 className="form-card__title">Accent colour</h2>
      <div className="chip-row" role="group" aria-label="Accent colour">
        {ACCENTS.map((a) => (
          <button type="button" className="chip" key={a} aria-pressed={accent === a} onClick={() => { setAccent(a); setAccentState(a); }}><span className="swatch-dot" data-accent={a} aria-hidden="true" />{a}</button>
        ))}
      </div>
      </section>
    </main>
  );
}
