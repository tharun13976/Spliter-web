import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { SpliterClient, SpliterError } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { CheckUsernameResult } from '../api/spliter-api.d.ts';
import { passwordProblem, strength, usernameKey, usernameProblem } from '../api/rules.ts';
import { backendLabel, isBackendUrl } from '../config.ts';
import { useAuth, type SignInResult } from '../auth.ts';
import { Link } from '../router.tsx';
import { Notice, errMsg } from './common.tsx';
import backendScript from '../../../backend/Code.gs?raw';

type Mode = 'signin' | 'signup' | 'forgot';

function BackendScript() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(backendScript); setCopied(true); } catch { /* use Download instead */ }
  };
  const download = () => {
    const href = URL.createObjectURL(new Blob([backendScript], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = href; a.download = 'Code.gs.txt'; a.click();
    URL.revokeObjectURL(href);
  };
  return (
    <div className="card">
      <h3>Get the backend script</h3>
      <p className="muted small">Paste this script into your Google Sheet (Extensions → Apps Script), then Deploy → New deployment → Web app (Execute as: Me, Access: Anyone). Then paste the Web App URL below.</p>
      <div className="row">
        <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy script'}</button>
        <button type="button" className="secondary" onClick={download}>Download .txt</button>
      </div>
    </div>
  );
}

export function RecoveryCode({ code, onContinue }: { code: string; onContinue: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { /* user can select it by hand */ }
  };
  return (
    <section className="card">
      <h2>Save your recovery code</h2>
      <p>If you forget your password, this code is the only way back in. It is shown once.</p>
      <p className="code" aria-label="Recovery code">{code}</p>
      <div className="row">
        <button type="button" className="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        {'share' in navigator && <button type="button" className="secondary" onClick={() => navigator.share({ text: code }).catch(() => {})}>Share</button>}
      </div>
      <label className="check"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /> I saved my recovery code</label>
      <button type="button" disabled={!saved} onClick={onContinue}>Continue</button>
    </section>
  );
}

export function AuthScreen({ lockedUrl, onDone }: { lockedUrl?: string; onDone: (r: SignInResult) => void }) {
  const { saved, notice } = useAuth();
  const [mode, setMode] = useState<Mode>('signin'); // create-account flow disabled for now: saved?.username ? 'signin' : 'signup'
  const [url, setUrl] = useState(lockedUrl ?? saved?.url ?? '');
  const [username, setUsername] = useState(saved?.username ?? '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avail, setAvail] = useState<CheckUsernameResult | null>(null);
  const [pending, setPending] = useState<{ result: SignInResult; code: string } | null>(null);

  const urlOk = isBackendUrl(url);
  const api = useMemo(() => (urlOk ? new SpliterClient(url, null, { deviceLabel: 'Web app' }) : null), [url, urlOk]);
  const key = usernameKey(username);

  useEffect(() => {
    setAvail(null);
    if (mode !== 'signup' || !api || usernameProblem(username)) return;
    let live = true;
    const t = setTimeout(() => {
      call(api, 'checkUsername', { username: key }).then(r => { if (live) setAvail(r); }).catch(() => {});
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [mode, api, username, key]);

  const switchMode = (m: Mode) => { setMode(m); setError(null); setPassword(''); setConfirm(''); };

  const run = async (fn: (api: SpliterClient) => Promise<void>) => {
    if (!api) return;
    setBusy(true); setError(null);
    try { await fn(api); } catch (e) {
      if (e instanceof SpliterError && e.code === 'BAD_CREDENTIALS') setError(mode === 'forgot' ? 'Wrong username or recovery code.' : 'Wrong username or password.');
      else setError(errMsg(e));
    } finally { setBusy(false); }
  };

  const checkBackend = async (a: SpliterClient) => {
    const p = await a.ping();
    if (p.version < 7 || !p.accounts) throw new Error('This backend is out of date. Redeploy backend/Code.gs (v7) as a New version.');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'signin') {
      return run(async a => {
        const cached = saved && saved.url === url && saved.username === key ? saved.salt : undefined;
        const r = await a.login(key, password, cached);
        onDone({ url, username: r.account.username, displayName: r.account.displayName, salt: r.salt, token: r.session.token });
      });
    }
    if (mode === 'signup') {
      return run(async a => {
        await checkBackend(a);
        const r = await a.register(key, displayName.trim() || key, password);
        setPending({ code: r.recoveryCode, result: { url, username: r.account.username, displayName: r.account.displayName, salt: r.salt, token: r.session.token } });
      });
    }
    return run(async a => {
      const r = await a.recoverPassword(key, recoveryInput.trim().toUpperCase(), password);
      setPending({ code: r.recoveryCode, result: { url, username: r.account.username, displayName: r.account.displayName, salt: r.salt, token: r.session.token } });
    });
  };

  if (pending) return <RecoveryCode code={pending.code} onContinue={() => onDone(pending.result)} />;

  const pwProblem = password ? passwordProblem(password, username) : null;
  const userProblem = username ? usernameProblem(username) : null;
  const canSubmit = !busy && urlOk && !usernameProblem(username) && password.length > 0 &&
    (mode === 'signin' || (!passwordProblem(password, username) && password === confirm &&
      (mode === 'forgot' ? recoveryInput.trim().length > 0 : avail?.available !== false)));

  return (
    <section className="card">
      <div className="tabs" role="tablist">
        {/* Create-account flow disabled for now: <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => switchMode('signup')}>Create account</button> */}
        <button type="button" role="tab" aria-selected={mode === 'signin'} onClick={() => switchMode('signin')}>Sign in</button>
      </div>
      {notice && <Notice kind="warn">{notice}</Notice>}
      {/* {mode === 'signup' && !lockedUrl && <BackendScript />} */}
      <form onSubmit={submit}>
        {lockedUrl ? (
          <p className="muted">Backend: {backendLabel(lockedUrl)}</p>
        ) : (
          <>
            <label>Backend address (your Google Sheet's Web App)
              <input inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
            </label>
            {url && !urlOk && <Notice kind="error">That is not a Google Apps Script Web App address (https://script.google.com/macros/s/…/exec).</Notice>}
            {urlOk && <p className="muted">You are signing in to: {backendLabel(url)}</p>}
          </>
        )}

        <label>Username
          <input autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={username} onChange={e => setUsername(e.target.value)} />
        </label>
        {mode === 'signup' && username && (
          <p className={userProblem || avail?.available === false ? 'bad' : 'good'}>
            {userProblem ?? (avail === null ? 'Checking…' : avail.available ? 'Available' : `${avail.reason || 'Taken'}${avail.suggestions.length ? '. Try: ' + avail.suggestions.join(', ') : ''}`)}
          </p>
        )}
        {mode === 'signup' && (
          <label>Your name in groups
            <input autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} />
          </label>
        )}
        {mode === 'forgot' && (
          <label>Recovery code
            <input autoCapitalize="characters" autoComplete="off" spellCheck={false} value={recoveryInput} onChange={e => setRecoveryInput(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" />
          </label>
        )}

        <label>{mode === 'forgot' ? 'New password' : 'Password'}
          <input type={show ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {mode !== 'signin' && (
          <>
            <label>Confirm password
              <input type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
            </label>
            {password && <p className={pwProblem ? 'bad' : 'good'}>{pwProblem ?? `Strength: ${strength(password, username)}`}</p>}
            {confirm && confirm !== password && <p className="bad">Passwords don't match</p>}
          </>
        )}
        <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show password</label>

        {error && <Notice kind="error">{error}</Notice>}
        <button type="submit" disabled={!canSubmit}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Reset password'}
        </button>
      </form>

      {mode === 'signin' && <button type="button" className="link" onClick={() => switchMode('forgot')}>Forgot password?</button>}
      {mode === 'forgot' && <button type="button" className="link" onClick={() => switchMode('signin')}>Back to sign in</button>}
      <p className="muted small">
        Your password never leaves this device: only a scrambled proof of it is sent, and only to the Google Sheet above. Your data goes only to your own sheet, not to us.
        {mode === 'signup' && <> By creating an account you accept the <Link to="/privacy">privacy policy</Link>.</>}
      </p>
    </section>
  );
}
