import { useState, type FormEvent } from 'react';
import { SpliterClient, pbkdf2Proof } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { SessionRow } from '../api/spliter-api.d.ts';
import { passwordProblem } from '../api/rules.ts';
import { backendLabel } from '../config.ts';
import { useAuth } from '../auth.ts';
import { ACCENTS, loadTheme, saveTheme, type Mode, type Theme } from '../theme.ts';
import { Link } from '../router.tsx';
import { encodeInvite } from '../core/inviteToken.ts';
import { Notice, Spinner, errMsg, useLoad } from './common.tsx';
import { RecoveryCode } from './AuthScreen.tsx';

export function AccountPage({ client }: { client: SpliterClient }) {
  const { saved, signOut, forget, setSalt } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [rcPw, setRcPw] = useState('');
  const [delPw, setDelPw] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const chooseTheme = (t: Theme) => {
    setTheme(t); saveTheme(t);
    // Best effort: the choice already works locally if this fails (offline etc.).
    // The shared client is typed for the v7 actions only, so widen it for this v8 action.
    (client as unknown as { call(a: string, p: object): Promise<unknown> })
      .call('updateProfile', { prefs: { theme: t.mode, accent: t.accent } }).catch(() => {});
  };
  const { data: sessions, reload } = useLoad<SessionRow[]>(null, () => call(client, 'listSessions'), [client]);

  if (!saved) return null;
  if (code) return <RecoveryCode code={code} onContinue={() => setCode(null)} />;

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setMsg(null);
    try { await fn(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const change = (e: FormEvent) => {
    e.preventDefault();
    return guard(async () => {
      const salt = await client.changePassword(oldPw, newPw, saved.salt);
      setSalt(salt); setOldPw(''); setNewPw(''); setMsg('Password changed. Other devices were signed out.'); reload();
    });
  };

  return (
    <>
      <h1>Account</h1>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice>{msg}</Notice>}

      <section className="card">
        <p><strong>{saved.displayName}</strong> · @{saved.username}</p>
        <p className="muted small">Backend: {backendLabel(saved.url)}</p>
        <button type="button" className="secondary" onClick={() => { if (confirm('Sign out on this device?')) signOut(); }}>Sign out</button>
        <button type="button" className="secondary" onClick={() => { if (confirm('Sign out of every device?')) guard(async () => { await call(client, 'logoutAll', {}); await signOut(); }); }}>Sign out everywhere</button>
      </section>

      <section className="card">
        <h2>Profile</h2>
        <p className="muted small">Avatar, display name and your name in each group. <Link to="/profile">Edit profile</Link></p>
        <h2>Sign in on another device</h2>
        <p className="muted small">The link holds only the backend address, not a password.</p>
        <button type="button" className="secondary" onClick={async () => {
          const link = `https://${location.host}/signin#${encodeInvite(saved.url, '', true)}`;
          try { await navigator.clipboard.writeText(link); setMsg('Sign-in link copied'); } catch { setError("Couldn't copy the link."); }
        }}>Copy sign-in link</button>
      </section>

      <section className="card">
        <h2>Appearance</h2>
        <div className="seg" role="group" aria-label="Mode">
          {(['system', 'light', 'dark'] as Mode[]).map(m => (
            <button key={m} type="button" className="secondary" aria-pressed={theme.mode === m} onClick={() => chooseTheme({ ...theme, mode: m })}>{m[0].toUpperCase() + m.slice(1)}</button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Accent colour">
          {ACCENTS.map(a => (
            <button key={a} type="button" className="secondary" aria-pressed={theme.accent === a} onClick={() => chooseTheme({ ...theme, accent: a })}>{a[0].toUpperCase() + a.slice(1)}</button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Your devices</h2>
        {!sessions ? <Spinner /> : (
          <ul className="plain">
            {sessions.map(s => (
              <li key={s.sessionId} className="row between">
                <span>{s.device || s.platform}{s.current && ' (this device)'}<span className="muted small"> · last used {new Date(s.lastUsedAt).toLocaleString()}</span></span>
                {!s.current && <button type="button" className="secondary" onClick={() => guard(async () => { await call(client, 'revokeSession', { sessionId: s.sessionId }); reload(); })}>Sign out</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <form className="card" onSubmit={change}>
        <h2>Change password</h2>
        <input type="password" autoComplete="current-password" aria-label="Current password" placeholder="Current password" value={oldPw} onChange={e => setOldPw(e.target.value)} />
        <input type="password" autoComplete="new-password" aria-label="New password" placeholder="New password" value={newPw} onChange={e => setNewPw(e.target.value)} />
        {newPw && passwordProblem(newPw, saved.username) && <p className="bad">{passwordProblem(newPw, saved.username)}</p>}
        <button type="submit" disabled={busy || !oldPw || !newPw || !!passwordProblem(newPw, saved.username)}>Change password</button>
      </form>

      <section className="card">
        <h2>New recovery code</h2>
        <p className="muted small">Replaces your old code. Enter your password to confirm.</p>
        <input type="password" autoComplete="current-password" aria-label="Password" placeholder="Password" value={rcPw} onChange={e => setRcPw(e.target.value)} />
        <button type="button" className="secondary" disabled={busy || !rcPw} onClick={() => guard(async () => {
          const r = await call(client, 'newRecoveryCode', { proof: await pbkdf2Proof(rcPw, saved.salt) });
          setRcPw(''); setCode(r.recoveryCode);
        })}>Get a new recovery code</button>
      </section>

      <section className="card">
        <h2>Delete my account</h2>
        <p className="muted small">Leaves every group, ends all sessions and removes your username, password and recovery data from the sheet. Admins of groups that still have members must remove them first.</p>
        <input type="password" autoComplete="current-password" aria-label="Password" placeholder="Password" value={delPw} onChange={e => setDelPw(e.target.value)} />
        <button type="button" className="danger" disabled={busy || !delPw} onClick={() => { if (confirm('Delete your account for good?')) guard(async () => {
          await call(client, 'deleteAccount', { proof: await pbkdf2Proof(delPw, saved.salt) });
          forget();
        }); }}>Delete my account</button>
      </section>

      <section className="card">
        <h2>Privacy</h2>
        <p className="muted small">This web app keeps your session and a copy of your groups in this browser (localStorage). No cookies, no analytics. Your data goes only to your own Google Sheet. It can't send notifications or read SMS. <Link to="/privacy-center">Privacy center</Link> · <Link to="/privacy">Privacy policy</Link> · <Link to="/delete-account">Delete-account help</Link></p>
      </section>
    </>
  );
}
