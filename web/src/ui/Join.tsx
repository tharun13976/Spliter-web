import { useState } from 'react';
import { SpliterClient, SpliterError, newRequestId } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { CheckInviteResult } from '../api/spliter-api.d.ts';
import { parseInvite } from '../api/invite.ts';
import { decodeInvite, extractToken } from '../core/inviteToken.ts';
import { backendLabel, isBackendUrl } from '../config.ts';
import { useAuth } from '../auth.ts';
import { Link, navigate } from '../router.tsx';
import { AuthScreen } from './AuthScreen.tsx';
import { Notice, Spinner, errMsg, useLoad } from './common.tsx';

interface Invite { url: string; code: string }

function readLegacy(search: string): Invite | null {
  const q = new URLSearchParams(search);
  const u = (q.get('u') ?? '').trim(), c = (q.get('c') ?? '').trim().toUpperCase();
  if (isBackendUrl(u) && /^[A-Z0-9]{6}$/.test(c)) return { url: u, code: c };
  const p = parseInvite(search);
  return p?.url && p.code && isBackendUrl(p.url) ? { url: p.url, code: p.code } : null;
}

function fromToken(text: string): Invite | null {
  const t = extractToken(text);
  const d = t ? decodeInvite(t) : null;
  return d && !d.signIn && isBackendUrl(d.url) ? { url: d.url, code: d.code } : null;
}

/** Reads `#SPL1-…` or `?t=SPL1-…` once, then removes the token from the address bar and history. */
function takeUrlToken(search: string): string {
  const raw = location.hash.slice(1) || new URLSearchParams(search).get('t') || '';
  if (location.hash || new URLSearchParams(search).has('t')) {
    const q = new URLSearchParams(search); q.delete('t');
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : ''));
  }
  return raw;
}

type Probe = { info: CheckInviteResult } | { failed: string; code: string };

const niceCode = (c: string) => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

function failure(p: { failed: string; code: string }, by?: string) {
  if (p.code === 'INVITE_EXPIRED') return `This invite has expired. Ask ${by || 'the person who invited you'} for a new link.`;
  if (p.code === 'INVITE_USED') return 'This invite was already used. Ask for a new one.';
  if (p.code === 'INVITE_REVOKED') return 'This invite was cancelled. Ask for a new one.';
  if (p.code === 'INVITE_INVALID') return "This invite isn't valid. Check the link or ask for a new one.";
  return p.failed;
}

export function JoinPage({ search }: { search: string }) {
  const [urlToken] = useState(() => takeUrlToken(search));
  const [pasted, setPasted] = useState('');
  const invite = fromToken(urlToken) ?? readLegacy(search) ?? fromToken(pasted) ?? (parseInvite(pasted)?.url && parseInvite(pasted)?.code && isBackendUrl(parseInvite(pasted)!.url!) ? { url: parseInvite(pasted)!.url!, code: parseInvite(pasted)!.code! } : null);
  const { saved, client, signIn } = useAuth();
  const [claim, setClaim] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const probe = useLoad<Probe | null>(null, async () => {
    if (!invite) return null;
    try {
      const c = new SpliterClient(invite.url);
      return { info: await call(c, 'checkInvite', invite.code.length === 8 ? { invite: invite.code } : { inviteCode: invite.code }) };
    } catch (e) {
      if (e instanceof SpliterError && e.code !== 'NETWORK') return { failed: errMsg(e), code: String(e.code) };
      throw e;
    }
  }, [invite?.url, invite?.code]);

  if (!invite) {
    return (
      <section className="card">
        <h1>Join a group</h1>
        <p className="muted small">Open the invite link, or paste it (or the SPL1-… text) here.</p>
        <textarea rows={3} aria-label="Invite link" value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Paste the invite link" />
        {pasted.trim() && <Notice kind="error">That isn't a valid Spliter invite.</Notice>}
        <Link to="/">Go to Spliter</Link>
      </section>
    );
  }
  if (probe.error) return <section className="card"><h1>Invite</h1><Notice kind="error">{probe.error}</Notice><Link to="/">Go to Spliter</Link></section>;
  if (!probe.data) return <Spinner />;
  if ('failed' in probe.data) return <section className="card"><h1>Invite</h1><Notice kind="error">{failure(probe.data)}</Notice><Link to="/">Go to Spliter</Link></section>;

  const info = probe.data.info;
  const sameBackend = !!saved && saved.url === invite.url;
  const otherBackend = !!saved?.session && saved.url !== invite.url;
  const role = info.role === 'Sub' ? 'Sub-member' : info.role === 'Manager' ? 'Manager' : 'Member';
  const until = info.expiresAt ? new Date(info.expiresAt).toLocaleString() : '';

  const join = async () => {
    if (!client) return;
    setBusy(true); setError(null);
    try {
      const r = await call(client, 'joinGroup', { inviteCode: invite.code, ...(claim ? { claimUserId: claim } : { name: name.trim() || saved?.displayName || undefined }), requestId: newRequestId() });
      navigate(`/group/${r.groupId}`, true);
    } catch (e) {
      setError(e instanceof SpliterError && e.code.startsWith('INVITE_') ? failure({ failed: errMsg(e), code: e.code }, info.invitedBy) : errMsg(e));
    } finally { setBusy(false); }
  };

  return (
    <>
      <section className="card">
        <h1>You're joining {info.groupName}</h1>
        {info.invitedBy
          ? <p>{info.invitedBy} invited you to <strong>{info.groupName}</strong> as <strong>{role}</strong>{until && <>, valid until {until}</>}.</p>
          : <p className="muted">{info.memberCount} {info.memberCount === 1 ? 'person' : 'people'} so far.</p>}
        {info.forName && <p className="muted small">This invite is for {info.forName}.</p>}
        <p className="muted small">{info.memberCount} {info.memberCount === 1 ? 'person' : 'people'} so far · {backendLabel(invite.url)}</p>
      </section>

      {otherBackend ? (
        <Notice kind="warn">You're signed in to a different backend. Sign out first (Account → Sign out), then open this link again.</Notice>
      ) : client && sameBackend ? (
        <section className="card">
          {(info.placeholders ?? []).length > 0 && (
            <label>Are you one of these people?
              <select value={claim} onChange={e => setClaim(e.target.value)}>
                <option value="">No, I'm new</option>
                {(info.placeholders ?? []).map(p => <option key={p.userId} value={p.userId}>{p.name}</option>)}
              </select>
            </label>
          )}
          {!claim && <label>Your name in this group<input value={name} placeholder={saved?.displayName} onChange={e => setName(e.target.value)} /></label>}
          {error && <Notice kind="error">{error}</Notice>}
          <button type="button" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join group'}</button>
          {invite.code.length === 8 && <p className="muted small">Code {niceCode(invite.code)}</p>}
        </section>
      ) : (
        <AuthScreen lockedUrl={invite.url} onDone={signIn} />
      )}
    </>
  );
}
