import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useClient } from '@/api/useClient';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { SpliterError } from '@/api/client';
import { passwordProblem } from '@/core/rules';
import type { SessionRow } from '@/api/spliter-api';

/** Account settings per AGENT_BUILD_SPEC.md §6.5. */
export default function AccountPage() {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const session = useSessionStore((s) => (backendId ? s.sessions[backendId] : undefined));
  const removeSession = useSessionStore((s) => s.remove);
  const setCurrentBackend = useCurrentBackendStore((s) => s.set);
  const navigate = useNavigate();
  const client = useClient(backendId ?? '', session?.scriptUrl ?? '', session?.sessionToken ?? null);

  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    client.call('listSessions', {}).then(setRows).catch((e) => setError(e instanceof SpliterError ? e.message : 'Could not load sessions'));
  }, [session, client]);

  if (!backendId || !session) {
    return (
      <main className="settings-page settings-page--flow">
        <h1>Account</h1>
        <p>You're not signed in.</p>
      </main>
    );
  }

  async function signOut(allDevices: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (allDevices) await client.call('logoutAll', { keepCurrent: false });
      else await client.logout();
      await removeSession(backendId!);
      await setCurrentBackend(null);
      navigate('/welcome');
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(sessionId: string) {
    setBusy(true);
    setError(null);
    try {
      await client.call('revokeSession', { sessionId });
      setRows((r) => r?.filter((row) => row.sessionId !== sessionId) ?? null);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  async function exportData() {
    setBusy(true);
    setError(null);
    try {
      const data = await client.call('exportMyData', {});
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'spliter-export.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="settings-page settings-page--flow">
      <h1>Account</h1>
      <p>Signed in as {session.email}</p>
      {error && <p role="alert">{error}</p>}

      <section>
        <h2>Sessions</h2>
        <ul>
          {(rows ?? []).map((row) => (
            <li key={row.sessionId}>
              {row.device} ({row.platform}) {row.current && '— this device'}
              {!row.current && (
                <button type="button" disabled={busy} onClick={() => revoke(row.sessionId)}>Revoke</button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" disabled={busy} onClick={() => signOut(false)}>Sign out</button>
        <button type="button" disabled={busy} onClick={() => signOut(true)}>Sign out everywhere</button>
      </section>

      <ChangePassword client={client} salt={session.salt} email={session.email} onSaltChanged={async (salt) => {
        await useSessionStore.getState().upsert({ ...session, salt });
      }} />

      <section>
        <h2>Export your data</h2>
        <button type="button" disabled={busy} onClick={exportData}>Download export</button>
      </section>

      <DeleteAccount client={client} salt={session.salt} onDeleted={async () => {
        await removeSession(backendId!);
        await setCurrentBackend(null);
        navigate('/welcome');
      }} />
    </main>
  );
}

function ChangePassword({ client, salt, email, onSaltChanged }: {
  client: ReturnType<typeof useClient>; salt: string; email: string; onSaltChanged: (salt: string) => void;
}) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    setDone(false);
    const problem = passwordProblem(newPassword, email);
    if (problem) { setError(problem); return; }
    if (newPassword !== confirm) { setError("Passwords don't match"); return; }
    setBusy(true);
    try {
      const newSalt = await client.changePassword(oldPassword, newPassword, salt);
      onSaltChanged(newSalt);
      setOldPassword(''); setNewPassword(''); setConfirm('');
      setDone(true);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Change password</h2>
      <label htmlFor="old-password">Current password</label>
      <input id="old-password" type="password" autoComplete="current-password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
      <label htmlFor="new-password">New password</label>
      <input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
      <label htmlFor="confirm-password">Confirm new password</label>
      <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      {done && <p>Password changed.</p>}
      <button type="button" disabled={busy} onClick={submit}>Change password</button>
    </section>
  );
}

function DeleteAccount({ client, salt, onDeleted }: { client: ReturnType<typeof useClient>; salt: string; onDeleted: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!password) { setError('Enter your password to confirm'); return; }
    setBusy(true);
    try {
      await client.deleteAccount(password, salt);
      onDeleted();
    } catch (e) {
      if (e instanceof SpliterError && e.code === 'ADMIN_TRANSFER_REQUIRED') {
        setError('Transfer admin in any group you manage with other members before deleting your account.');
      } else {
        setError(e instanceof SpliterError ? e.message : 'Something went wrong');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Delete account</h2>
      <p>This can't be undone. If you're the admin of a group with other members, transfer admin first.</p>
      <label htmlFor="delete-password">Password</label>
      <input id="delete-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={submit}>Delete my account</button>
    </section>
  );
}
