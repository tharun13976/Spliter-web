import { useState } from 'react';
import { checkBackendUrl } from '@/core/backend';
import type { Ping } from '@/api/spliter-api';

const LAST_URL_KEY = 'spliter.lastBackendUrl';

export function getRememberedBackendUrl(): string {
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem(LAST_URL_KEY) ?? '';
}

/**
 * Step 1 of every auth flow (AGENT_BUILD_SPEC.md §6.2/§7.1): the person pastes the Apps Script
 * `/exec` URL for the backend they want to use, we GET-ping it, and only then move on. The URL itself
 * is not a secret, so remembering the last one typed is a convenience, not a privacy concern.
 */
export function BackendField({ onReady }: { onReady: (url: string, ping: Ping) => void }) {
  const [url, setUrl] = useState(getRememberedBackendUrl());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    setChecking(true);
    setError(null);
    const result = await checkBackendUrl(url);
    setChecking(false);
    if (!result.ok) { setError(result.message); return; }
    localStorage.setItem(LAST_URL_KEY, url.trim());
    onReady(url.trim(), result.ping);
  }

  return (
    <div className="backend-field">
      <label htmlFor="backend-url">Backend address</label>
      <input
        id="backend-url"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://script.google.com/macros/s/.../exec"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={check} disabled={checking || url.trim() === ''}>
        {checking ? 'Checking…' : 'Continue'}
      </button>
    </div>
  );
}
