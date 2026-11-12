import { useState } from 'react';
import { decodeInvite, extractToken } from '../core/inviteToken.ts';
import { isBackendUrl } from '../config.ts';
import type { SignInResult } from '../auth.ts';
import { AuthScreen } from './AuthScreen.tsx';
import { Link } from '../router.tsx';
import { Notice } from './common.tsx';

const read = (text: string): string | null => {
  const t = extractToken(text);
  const d = t ? decodeInvite(t) : null;
  return d?.signIn && isBackendUrl(d.url) ? d.url : null;
};

/** `/signin#SPL1S-…` (or `?t=`) or a pasted link: sign in on a new browser without typing the address. Not a credential. */
export function SignInLink({ search, onDone }: { search: string; onDone: (r: SignInResult) => void }) {
  const [fromUrl] = useState(() => {
    const raw = location.hash.slice(1) || new URLSearchParams(search).get('t') || '';
    if (raw) history.replaceState(null, '', location.pathname); // never leave the token in the address bar
    return read(raw);
  });
  const [pasted, setPasted] = useState('');
  const url = fromUrl ?? read(pasted);

  if (url) return <AuthScreen lockedUrl={url} onDone={onDone} />;
  return (
    <section className="card">
      <h1>Sign in on this device</h1>
      <p className="muted small">Paste your sign-in link. You still need your password.</p>
      <textarea rows={3} aria-label="Sign-in link" value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Paste your sign-in link" />
      {pasted.trim() && <Notice kind="error">That isn't a valid sign-in link.</Notice>}
      <Link to="/">Back</Link>
    </section>
  );
}
