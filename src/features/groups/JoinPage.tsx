import { useLayoutEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackLink } from '@/ui/BackLink';
import { useCurrentSession } from '@/features/auth/useSignedIn';
import type { CheckInviteResult, MembershipRef } from '@/api/spliter-api';
import { clientRegistry, isScriptUrl, SpliterClient, SpliterError } from '@/api/client';
import { parseInvite } from '@/core/invite';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { backendIdFor, useSessionStore } from '@/store/session';
import { useSpacesStore } from '@/store/spaces';

type PendingInvite = { invite: string; backendId: string; backendUrl: string; details: CheckInviteResult };
type AuthState = { invite?: string; backendUrl?: string };

const rememberedUrl = () => {
  try { return localStorage.getItem('spliter.lastBackendUrl') ?? ''; } catch { return ''; }
};

export default function JoinPage() {
  const navigate = useNavigate();
  const sessions = useSessionStore((state) => state.sessions);
  const signedIn = !!useCurrentSession().session;
  const [inviteText, setInviteText] = useState('');
  const [backendUrl, setBackendUrl] = useState(rememberedUrl);
  const [pending, setPending] = useState<PendingInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    const token = window.location.hash.slice(1);
    if (!token) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    setInviteText(token);
  }, []);

  async function checkInvite() {
    setError(null);
    setPending(null);
    const parsed = parseInvite(inviteText);
    if (!parsed || !parsed.code || parsed.signIn) {
      setError('Enter an invitation link, token, or 8-character invite code.');
      return;
    }
    const url = parsed.url ?? backendUrl.trim();
    const localMockUrl = import.meta.env.DEV && /^http:\/\/localhost:\d+\/exec$/.test(url);
    if (!isScriptUrl(url) && !localMockUrl) {
      setError('Enter the Apps Script /exec address for this invitation.');
      return;
    }

    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const details = await client.call('checkInvite', { invite: parsed.code });
      const backendId = await backendIdFor(url);
      setBackendUrl(url);
      try { localStorage.setItem('spliter.lastBackendUrl', url); } catch { /* best-effort */ }
      setPending({ invite: parsed.code, backendId, backendUrl: url, details });
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't check that invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function continueToGroup() {
    if (!pending) return;
    setError(null);
    setBusy(true);
    try {
      const backendId = pending.backendId;
      const session = useSessionStore.getState().sessions[backendId];
      if (!session) {
        goToAuth(pending.details.hasAccount ? '/sign-in' : '/sign-up');
        return;
      }

      const client = clientRegistry.get(backendId, session.scriptUrl, session.sessionToken);
      const joined = await client.joinGroup(pending.invite);
      const membership: MembershipRef = {
        userId: joined.userId,
        groupId: joined.groupId,
        groupName: pending.details.groupName,
        role: joined.role,
        isAdmin: joined.role === 'Admin',
        kind: 'GROUP',
      };
      const memberships = session.memberships.filter((item) => item.groupId !== joined.groupId);
      await useSessionStore.getState().upsert({ ...session, memberships: [...memberships, membership] });
      await useCurrentBackendStore.getState().set(backendId);
      await useSpacesStore.getState().setSelected({ ...membership, backendId, groupName: membership.groupName });
      navigate(`/groups/${backendId}/${joined.groupId}/balances`, { replace: true });
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't join that group.");
    } finally {
      setBusy(false);
    }
  }

  function goToAuth(path: '/sign-in' | '/sign-up') {
    if (!pending) return;
    navigate(path, { state: { invite: pending.invite, backendUrl: pending.backendUrl } satisfies AuthState });
  }

  return (
    <main className="flow-page">
      <h1>Join a group</h1>
      <p>Paste an invitation link, token, or code. Invitation links are removed from the address bar as soon as this page opens.</p>
      <label htmlFor="join-invite">Invitation</label>
      <textarea id="join-invite" rows={3} value={inviteText} onChange={(event) => { setInviteText(event.target.value); setPending(null); }} />
      {!parseInvite(inviteText)?.url && (
        <>
          <label htmlFor="join-backend">Apps Script /exec address</label>
          <input id="join-backend" type="url" inputMode="url" value={backendUrl} onChange={(event) => setBackendUrl(event.target.value)} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {!pending ? (
        <button type="button" disabled={busy || !inviteText.trim()} onClick={checkInvite}>{busy ? 'Checking…' : 'Check invitation'}</button>
      ) : (
        <section aria-labelledby="invite-details-heading">
          <h2 id="invite-details-heading">Invitation details</h2>
          <p>{pending.details.groupName}</p>
          <p>Invited by {pending.details.invitedBy} · {pending.details.role}</p>
          <p>Expires {new Date(pending.details.expiresAt).toLocaleString()} · {pending.details.memberCount} members</p>
          {pending.details.email && <p>For {pending.details.email}</p>}
          {pending.details.forName && <p>Joining as {pending.details.forName}</p>}
          {sessions[pending.backendId] && (
            <button type="button" disabled={busy} onClick={continueToGroup}>{busy ? 'Joining…' : 'Join group'}</button>
          )}
          {!sessions[pending.backendId] && (
            <>
              <button type="button" disabled={busy} onClick={() => goToAuth('/sign-in')}>Sign in to join</button>
              <button type="button" disabled={busy} onClick={() => goToAuth('/sign-up')}>Create account to join</button>
            </>
          )}
        </section>
      )}
      <p><BackLink fallback={signedIn ? '/groups' : '/welcome'} /></p>
    </main>
  );
}
