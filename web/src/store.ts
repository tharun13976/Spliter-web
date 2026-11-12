import type { HomeResult } from './api/spliter-api.d.ts';

/** What stays in this browser: where the backend is, who signed in, the cached password salt and the session token. Never the password. */
export interface Saved { url: string; username: string; displayName: string; salt: string; session: string | null }

const KEY = 'spliter.account';
const CACHE = 'spliter.cache.';

export const loadSaved = (): Saved | null => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
};
export const writeSaved = (s: Saved | null) => {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* private mode / quota */ }
};

/** Read-only cache of server answers, for offline reading. */
export const cacheKey = { home: CACHE + 'home', group: (id: string) => CACHE + 'group.' + id };
export function cacheGet<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
export function cachePut(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota */ }
}
export function wipeCaches() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE)) localStorage.removeItem(k);
  } catch { /* ignore */ }
}
export type { HomeResult };
