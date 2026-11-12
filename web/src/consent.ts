import policy from '../../docs/privacy-policy.md?raw';

/** Taken from the "Policy version:" line of docs/privacy-policy.md so the two never drift apart. */
export const POLICY_VERSION: string = /Policy version:\s*(\S+)/.exec(policy)?.[1] ?? 'unknown';

/** Optional switches that make sense on the web (notification and SMS capture are Android-only). All default OFF. */
export const OPTIONAL_CONSENTS = [
  { key: 'billReminders', title: 'Bill reminders', text: 'Calendar files and in-app reminders for your bills.' },
  { key: 'scanScreenshots', title: 'Scan screenshots', text: 'Read amounts from screenshots you upload. Done in this browser only; nothing is uploaded.' },
  { key: 'invitationNotices', title: 'Invitation notices', text: 'Show a notice when someone invites you to a group.' },
] as const;

export interface ConsentRecord { policyVersion: string; acceptedAt: string; terms: true; optional: Record<string, boolean> }

const KEY = 'spliter.consent';
const HISTORY = 'spliter.consent.history';

export function loadConsent(): ConsentRecord | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}
export function loadConsentHistory(): ConsentRecord[] {
  try { return JSON.parse(localStorage.getItem(HISTORY) ?? '[]'); } catch { return []; }
}
export function saveConsent(optional: Record<string, boolean>): ConsentRecord {
  const rec: ConsentRecord = { policyVersion: POLICY_VERSION, acceptedAt: new Date().toISOString(), terms: true, optional };
  try {
    localStorage.setItem(KEY, JSON.stringify(rec));
    localStorage.setItem(HISTORY, JSON.stringify([rec, ...loadConsentHistory()].slice(0, 20)));
  } catch { /* private mode / quota */ }
  return rec;
}
/** True when the person has never agreed, or agreed to an older policy. */
export const consentNeeded = (c: ConsentRecord | null) => !c || c.policyVersion !== POLICY_VERSION;

/** Best effort: copy the record to Accounts.Prefs_Json.consent (same shape as the server accepts). */
export function syncConsent(client: { call(a: string, p: object): Promise<unknown> }, rec: ConsentRecord) {
  return client.call('updateProfile', { prefs: { consent: { policyVersion: rec.policyVersion, acceptedAt: rec.acceptedAt, optional: rec.optional } } }).catch(() => {});
}

/** Remove everything this app keeps in the browser. */
export function clearBrowserData() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('spliter.')) localStorage.removeItem(k); } catch { /* ignore */ }
}
