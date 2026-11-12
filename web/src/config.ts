import { isScriptUrl } from './api/spliterClient.ts';

export const DEVELOPER_NAME: string = import.meta.env.VITE_DEVELOPER_NAME ?? 'the Spliter developer';
export const CONTACT_EMAIL: string = import.meta.env.VITE_CONTACT_EMAIL ?? 'contact@example.invalid';
export const POLICY_DATE: string = import.meta.env.VITE_POLICY_DATE ?? new Date().toISOString().slice(0, 10);

/** Real Apps Script URLs only; a local test backend is accepted in `npm run dev` builds. */
export const isBackendUrl = (u: string) =>
  isScriptUrl(u) || (import.meta.env.DEV && /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}\/exec$/.test(u.trim()));

/** "script.google.com … AKfy1234" so people can see which backend they are signing in to. */
export function backendLabel(u: string): string {
  const m = /\/macros\/s\/([^/]+)\/exec$/.exec(u.trim());
  if (m) return `script.google.com … ${m[1].slice(-8)}`;
  try { return new URL(u).host; } catch { return u; }
}
