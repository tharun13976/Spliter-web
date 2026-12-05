import { useState } from 'react';
import { getStoredAccent, getStoredTheme, getStoredCustomAccent, normalizeHex, setAccent, setCustomAccent, setTheme, type Accent, type ThemeMode } from '@/store/preferences';

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];
const ACCENTS: Exclude<Accent, 'custom'>[] = ['indigo', 'teal', 'rose', 'amber', 'green', 'slate', 'blue', 'sky', 'cyan', 'purple', 'fuchsia', 'pink', 'red', 'orange', 'brown', 'emerald', 'lime', 'olive', 'yellow', 'coral', 'crimson', 'magenta', 'violet', 'navy', 'ocean', 'mint', 'maroon', 'gold', 'charcoal'];


export default function AppearancePage() {
  const [theme, setThemeState] = useState(getStoredTheme());
  const [accent, setAccentState] = useState(getStoredAccent());
  const [hex, setHex] = useState(getStoredCustomAccent());
  const normalized = normalizeHex(hex);
  const applyHex = (value: string) => {
    const valid = normalizeHex(value);
    if (valid) { setCustomAccent(valid); setAccentState('custom'); }
  };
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
      <section className="form-card">
      <h2 className="form-card__title">Custom colour</h2>
      <p className="custom-accent__hint">Enter a hex code or pick a colour. Changes apply instantly.</p>
      <div className="custom-accent">
        <label className="custom-accent__swatch" style={{ background: normalized ?? 'transparent' }} title="Pick a colour">
          <input type="color" aria-label="Pick a colour" value={normalized ?? '#4f46e5'} onChange={(e) => { setHex(e.target.value); applyHex(e.target.value); }} />
        </label>
        <div className="custom-accent__field">
          <span aria-hidden="true">#</span>
          <input type="text" inputMode="text" autoComplete="off" spellCheck={false} aria-label="Hex colour code" aria-describedby="hex-status" placeholder="4F46E5" maxLength={7} value={hex.replace(/^#/, '')} aria-invalid={!normalized} onChange={(e) => { setHex(e.target.value); applyHex(e.target.value); }} />
        </div>
        <button type="button" className="custom-accent__use" disabled={!normalized} onClick={() => normalized && applyHex(normalized)}>{accent === 'custom' ? 'Applied' : 'Use colour'}</button>
      </div>
      <p id="hex-status" className={normalized ? 'custom-accent__status' : 'custom-accent__status custom-accent__status--error'} aria-live="polite">
        {normalized ? (accent === 'custom' ? `Using ${normalized.toUpperCase()}` : 'Press “Use colour” to apply') : 'Enter 3 or 6 hex digits, e.g. 4F46E5'}
      </p>
      </section>
    </main>
  );
}
