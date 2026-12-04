/**
 * Privacy center (AGENT_BUILD_SPEC.md §13.2, authenticated `/privacy-center`): what's stored where,
 * optional consent switches, consent history, data export, "Clear this browser", account deletion,
 * and policy links. No analytics statement, as required.
 */
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useConsentStore } from '@/store/consent';
import { dbClearAll } from '@/store/database';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSpacesStore } from '@/store/spaces';
import { POLICY_VERSION, type ConsentOptional } from '@/core/consent';

const OPTIONAL_LABELS: Record<keyof ConsentOptional, string> = {
  billReminders: 'Bill reminders (calendar export guidance)',
  screenshotScan: 'Scan payment screenshots in this browser',
  invitationNotices: 'Invitation notices while the app is open',
};

export default function PrivacyCenterPage() {
  const record = useConsentStore((s) => s.record);
  const accept = useConsentStore((s) => s.accept);
  const navigate = useNavigate();
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(false);

  async function toggle(key: keyof ConsentOptional) {
    await accept({ ...record?.optional, [key]: !record?.optional[key] });
  }

  async function clearBrowser() {
    if (!confirm("Sign out of all accounts on this device and delete everything Spliter stored in this browser? This doesn't delete anything from any Google Sheet.")) return;
    setClearing(true);
    try {
      await dbClearAll();
      useSessionStore.setState({ sessions: {} });
      await useCurrentBackendStore.getState().set(null);
      await useSpacesStore.getState().setSelected(null);
      setCleared(true);
      setTimeout(() => navigate('/welcome'), 1200);
    } finally {
      setClearing(false);
    }
  }

  return (
    <main>
      <h1>Privacy center</h1>

      <section>
        <h2>What's stored where</h2>
        <p>Your groups, expenses, roles and your personal Ledger are stored in a Google Sheet that you or your group's admin own — everyone in a group, and that sheet's owner, can see it. Your signed-in accounts, cached snapshots, filters and local theme stay only in this browser. Spliter has no server of its own and uses no analytics.</p>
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
                <input type="checkbox" checked={!!record?.optional[key]} onChange={() => toggle(key)} />
                {' '}{OPTIONAL_LABELS[key]}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Your data</h2>
        <p><Link to="/account">Download my data, change password, manage devices or delete my account →</Link></p>
      </section>

      <section>
        <h2>Clear this browser</h2>
        <p>Signs you out of every account on this device and deletes everything Spliter stored here (sessions, cached groups/Ledger, filters, theme, consent). It does not delete anything from any Google Sheet.</p>
        {cleared ? <p>Cleared. Taking you to Welcome…</p> : (
          <button type="button" disabled={clearing} onClick={clearBrowser}>{clearing ? 'Clearing…' : 'Clear this browser'}</button>
        )}
      </section>

      <section>
        <h2>Policies</h2>
        <p><Link to="/privacy">Privacy policy</Link> · <Link to="/terms">Terms</Link> · <Link to="/delete-account">Delete account (no sign-in needed)</Link></p>
      </section>

      <p>No analytics or ads are used anywhere in Spliter.</p>
    </main>
  );
}
