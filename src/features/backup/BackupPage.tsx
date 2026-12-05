/**
 * Encrypted backup export (AGENT_BUILD_SPEC.md §13.1): SPLITER4 only. Contents are limited to
 * memberships/role/personal flag, backend URL + email per signed-in account, and theme — never
 * passwords, proofs, session tokens, PIN, or consent choices. Shows a never/older-than-30-days warning.
 */
import { useEffect, useState } from 'react';
import { encryptBackup, type BackupFile, type BackupMembership } from '@/core/backup';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { getStoredTheme, getStoredAccent } from '@/store/preferences';
import { dbGet, dbSet } from '@/store/database';
import { isDemoBackend } from '@/features/demo';
import { listMessages } from '@/store/messageCache';
import { useSpacesStore } from '@/store/spaces';

const LAST_BACKUP_KEY = 'lastBackupAt';

export default function BackupPage() {
  const sessions = useSessionStore((s) => s.sessions);
  const currentBackendId = useCurrentBackendStore((s) => s.backendId);
  const selectedSpace = useSpacesStore((s) => s.selected);
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(null);

  useEffect(() => { dbGet<number>('meta', LAST_BACKUP_KEY).then((v) => setLastBackupAt(v ?? null)); }, []);

  // Demo mode is a session-store entry only for convenience; it is not a real signed-in backend
  // and must never appear in an exported backup (AGENT_BUILD_SPEC.md §14).
  const accounts = Object.values(sessions).filter((s) => !isDemoBackend(s.backendId));
  const warning = lastBackupAt === null
    ? "You've never backed up."
    : Date.now() - lastBackupAt > 30 * 86_400_000
      ? `Your last backup was over 30 days ago (${new Date(lastBackupAt).toLocaleDateString()}).`
      : null;

  async function doExport() {
    setError(null);
    if (passphrase.length < 8) { setError('Passphrase must be at least 8 characters'); return; }
    if (passphrase !== confirm) { setError("Passphrases don't match"); return; }
    if (accounts.length === 0) { setError('Sign in to at least one account first'); return; }
    setBusy(true);
    try {
      const memberships: BackupMembership[] = accounts.flatMap((s) =>
        s.memberships.map((m) => ({ userId: m.userId, baseUrl: s.scriptUrl, groupId: m.groupId, groupName: m.groupName, isAdmin: m.isAdmin, role: m.role, personal: m.kind === 'PERSONAL' })),
      );
      const activeUserId = selectedSpace && !isDemoBackend(selectedSpace.backendId)
        ? selectedSpace.userId
        : accounts.find((s) => s.backendId === currentBackendId)?.memberships[0]?.userId ?? memberships[0]?.userId ?? '';
      const file: BackupFile = {
        v: 4, exportedAt: Date.now(), activeUserId,
        memberships, accounts: accounts.map((s) => ({ baseUrl: s.scriptUrl, email: s.email })),
        theme: { theme: getStoredTheme(), accent: getStoredAccent() },
        messageMarks: await listMessages(),
      };
      const text = await encryptBackup(file, passphrase);
      const blob = new Blob([text], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spliter-backup-${new Date().toISOString().slice(0, 10)}.spliter`;
      a.click();
      URL.revokeObjectURL(url);
      await dbSet('meta', LAST_BACKUP_KEY, Date.now());
      setLastBackupAt(Date.now());
      setPassphrase(''); setConfirm('');
    } catch {
      setError('Could not create the backup');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="settings-page settings-page--flow">
      <h1>Backup</h1>
      {warning && <p role="alert">{warning}</p>}
      <p>Creates an encrypted <code>.spliter</code> file with your signed-in backends, email addresses, memberships and theme. It never includes passwords, session tokens, your PIN, or consent choices.</p>

      <label htmlFor="backup-pass">Passphrase</label>
      <input id="backup-pass" type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      <label htmlFor="backup-pass-confirm">Confirm passphrase</label>
      <input id="backup-pass-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />

      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={doExport}>{busy ? 'Creating…' : 'Download backup'}</button>
    </main>
  );
}
