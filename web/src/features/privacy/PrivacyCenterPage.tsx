/**
 * Privacy center (AGENT_BUILD_SPEC.md §13.2, authenticated `/privacy-center`): what's stored where,
 * optional consent switches, consent history, data export, "Clear this browser", account deletion,
 * and policy links. No analytics statement, as required.
 */
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useConsentStore } from '@/store/consent';
import { clearSpliterLocalData } from '@/store/database';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSpacesStore } from '@/store/spaces';
import { POLICY_VERSION, type ConsentOptional } from '@/core/consent';
import { applyTheme } from '@/store/preferences';
import { clientRegistry } from '@/api/client';
import { isDemoBackend } from '@/features/demo';

const OPTIONAL_LABELS: Record<keyof ConsentOptional, string> = {
  billReminders: 'Bill reminders (calendar export guidance)',
  screenshotScan: 'Scan payment screenshots in this browser',
  invitationNotices: 'Invitation notices while the app is open',
};

export default function PrivacyCenterPage() {
  const record = useConsentStore((s) => s.record);
  const accept = useConsentStore((s) => s.accept);
  const sessions = useSessionStore((s) => s.sessions);
  const currentBackendId = useCurrentBackendStore((s) => s.backendId);
  const demoMode = isDemoBackend(currentBackendId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [consentSyncError, setConsentSyncError] = useState<string | null>(null);

  async function toggle(key: keyof ConsentOptional) {
    if (demoMode) return;
    setConsentSyncError(null);
    const updated = await accept({ ...record?.optional, [key]: !record?.optional[key] });
    const results = await Promise.allSettled(Object.values(sessions).filter((session) => !isDemoBackend(session.backendId)).map(async (session) => {
      const client = clientRegistry.get(session.backendId, session.scriptUrl, session.sessionToken);
      const result = await client.call('updateProfile', { prefs: { ...session.account.prefs, consent: updated } });
      await useSessionStore.getState().upsert({ ...session, account: result.account });
    }));
    if (results.some((result) => result.status === 'rejected')) {
      setConsentSyncError('Saved on this browser, but could not update consent on every signed-in account.');
    }
  }

  async function clearBrowser() {
    if (!confirm("Sign out of all accounts on this device and delete everything Spliter stored in this browser? This doesn't delete anything from any Google Sheet.")) return;
    setClearing(true);
    setClearError(null);
    try {
      await clearSpliterLocalData();
      queryClient.clear();
      useSessionStore.setState({ sessions: {}, hydrated: true });
      useCurrentBackendStore.setState({ backendId: null, hydrated: true });
      useSpacesStore.setState({ selected: null, lastAdd: null, hydrated: true });
      useConsentStore.setState({ record: null, hydrated: true });
      applyTheme('system', 'indigo');
      setCleared(true);
      setTimeout(() => navigate('/welcome'), 1200);
    } catch {
      setClearError('Some browser data could not be cleared. Try again in this browser settings.');
    } finally {
      setClearing(false);
    }
  }

  return (
    <main className="settings-page settings-page--flow">
      <h1>Privacy center</h1>

      <section>
        <h2>What's stored where</h2>
        <p>Your groups, expenses, roles and personal Ledger entries live in a Google Sheet controlled by you or the group admin. Group members with access and the sheet owner can see shared-sheet data; only you and the owner of your separate PERSONAL sheet can see Ledger data.</p>
        <p>This browser stores your sessions and cached data in IndexedDB, small preferences such as theme and remembered sign-in details in localStorage, and the public app shell in Cache Storage. Browser storage is readable by this browser and is not encrypted by Spliter. The original payment message and screenshot are not retained; only parsed fields may be kept in IndexedDB. Spliter has no server of its own and uses no analytics.</p>
      </section>

      <section>
        <h2>Your consent</h2>
        {record ? (
          <p>You agreed to policy version {record.policyVersion} on {new Date(record.acceptedAt).toLocaleString()}.</p>
        ) : (
          <p>No consent recorded yet on this device (current policy: {POLICY_VERSION}).</p>
        )}
        <ul>
          {(Object.keys(OPTIONAL_LABELS) as (keyof ConsentOptional)[]).map((key) => (
            <li key={key}>
              <label>
                <input type="checkbox" checked={!!record?.optional[key]} disabled={demoMode} onChange={() => toggle(key)} />
                {' '}{OPTIONAL_LABELS[key]}
              </label>
            </li>
          ))}
        </ul>
        {consentSyncError && <p role="alert">{consentSyncError}</p>}
        {demoMode && <p>Consent settings are disabled in demo mode.</p>}
      </section>

      <section>
        <h2>Export your data</h2>
        <p>Download a readable JSON export from the signed-in account's Google Sheet, or create an encrypted SPLITER4 backup for sign-in details, memberships, theme, and parsed payment marks. The backup does not include passwords, sessions, PINs, or consent choices.</p>
        <p><Link to="/account">Download readable data</Link> · <Link to="/backup">Create encrypted backup</Link></p>
      </section>

      <section>
        <h2>Delete your account</h2>
        <p>Account deletion contacts the connected sheet and removes account records according to the group and admin rules. It is different from clearing this browser, which only removes local Spliter data.</p>
        <p><Link to="/account">Delete an account while signed in</Link> · <Link to="/delete-account">Deletion information without signing in</Link></p>
      </section>

      <section>
        <h2>Clear this browser</h2>
        <p>Removes this browser's saved sign-in tokens and Spliter data (cached groups/Ledger, parsed payment marks, preferences, consent, and app-shell caches). This does not revoke sessions on other devices or delete anything from a Google Sheet.</p>
        {cleared ? <p>Cleared. Taking you to Welcome…</p> : (
          <button type="button" disabled={clearing} onClick={clearBrowser}>{clearing ? 'Clearing…' : 'Clear this browser'}</button>
        )}
        {clearError && <p role="alert">{clearError}</p>}
      </section>

      <section>
        <h2>Policies</h2>
        <p><Link to="/privacy">Privacy policy</Link> · <Link to="/terms">Terms</Link> · <Link to="/delete-account">Delete account (no sign-in needed)</Link></p>
      </section>

      <p>No analytics or ads are used anywhere in Spliter.</p>
    </main>
  );
}
