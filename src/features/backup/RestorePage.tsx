/**
 * Restore from an encrypted backup (AGENT_BUILD_SPEC.md §13.1, public route). Decrypts, shows what it
 * contains, then hands each account off to the normal sign-in screen (prefilled) — memberships are
 * loaded fresh from the backend after signing in, never trusted from the file itself.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { decryptBackup, type BackupFile } from '@/core/backup';
import { FEATURE_FLAGS } from '@/config/featureFlags';

export default function RestorePage() {
  const [file, setFile] = useState<globalThis.File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const navigate = useNavigate();

  async function decode() {
    setError(null);
    if (!file) { setError('Choose a .spliter backup file'); return; }
    setBusy(true);
    try {
      const text = await file.text();
      const result = await decryptBackup(text, passphrase);
      if ((result as { v?: number }).v !== 4) throw new Error('Unsupported older backup.');
      setBackup(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that backup');
    } finally {
      setBusy(false);
    }
  }

  function signInTo(account: { baseUrl: string; email: string }) {
    try {
      localStorage.setItem('spliter.lastBackendUrl', account.baseUrl);
      localStorage.setItem('spliter.lastEmail', account.email);
    } catch { /* best-effort */ }
    navigate('/sign-in');
  }

  if (backup) {
    return (
      <main className="settings-page settings-page--flow">
        <h1>Backup contents</h1>
        <p>Exported {new Date(backup.exportedAt).toLocaleString()}</p>
        <h2>Accounts</h2>
        <ul>
          {backup.accounts.map((a) => (
            <li key={a.baseUrl + a.email}>
              {a.email}
              {' '}<button type="button" onClick={() => signInTo(a)}>Sign in</button>
            </li>
          ))}
        </ul>
        <h2>Memberships</h2>
        <ul>
          {backup.memberships.map((m) => (
            <li key={m.baseUrl + m.groupId}>{m.groupName} — {m.role}{m.personal && FEATURE_FLAGS.personalLedger ? ' (Ledger)' : ''}</li>
          ))}
        </ul>
        <p>Sign in to each account above; {FEATURE_FLAGS.personalLedger ? 'your groups and Ledger will load fresh' : 'your groups will load fresh'} from each backend.</p>
      </main>
    );
  }

  return (
    <main className="settings-page settings-page--flow">
      <h1>Restore from backup</h1>
      <label htmlFor="restore-file">Backup file</label>
      <input id="restore-file" type="file" accept=".spliter,text/plain" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <label htmlFor="restore-pass">Passphrase</label>
      <input id="restore-pass" type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={decode}>{busy ? 'Decrypting…' : 'Open backup'}</button>
    </main>
  );
}
