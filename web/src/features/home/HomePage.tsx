/**
 * Home (AGENT_BUILD_SPEC.md §8.1): cross-group total, one card per real SHARED group across every
 * signed-in backend, invitation cards, and the due-bill count. PERSONAL Ledger groups are excluded
 * from cards and totals. A failed backend only loses its own numbers, never the others'.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { formatRupees } from '@/core/money';
import { SpliterError, clientRegistry } from '@/api/client';
import { useSessionStore } from '@/store/session';
import { emitSessionEnded } from '@/store/authEvents';
import { useHomeData } from './useHomeData';

export default function HomePage() {
  const { entries, loading, refresh } = useHomeData();
  const sessions = useSessionStore((s) => s.sessions);
  const [respondBusy, setRespondBusy] = useState<string | null>(null);
  const [respondError, setRespondError] = useState<string | null>(null);

  const groupEntries = entries.flatMap((e) =>
    (e.result?.groups ?? []).filter((g) => g.kind === 'GROUP').map((g) => ({ ...g, backendId: e.backendId })),
  );
  const netPaise = groupEntries.reduce((a, g) => a + g.myBalancePaise, 0);
  const billsDue = entries.reduce((a, e) => a + (e.result?.billsDue ?? 0), 0);
  const invitations = entries.flatMap((e) => (e.result?.invitations ?? []).map((inv) => ({ ...inv, backendId: e.backendId })));

  async function respond(backendId: string, inv: { kind: string; groupId: string; inviteId?: string }, accept: boolean) {
    const session = sessions[backendId];
    if (!session) return;
    const key = inv.inviteId ?? inv.groupId;
    setRespondBusy(key);
    setRespondError(null);
    try {
      const client = clientRegistry.get(backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(backendId) });
      await client.call('respondInvitation', inv.inviteId ? { accept, inviteId: inv.inviteId } : { accept, groupId: inv.groupId });
      await refresh();
    } catch (e) {
      setRespondError(e instanceof SpliterError ? e.message : "Couldn't update that invitation");
    } finally {
      setRespondBusy(null);
    }
  }

  return (
    <main>
      <h1>Home</h1>
      <p>
        <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </p>

      <section>
        <h2>Across your groups</h2>
        {groupEntries.length === 0 ? (
          <p>No groups yet.</p>
        ) : netPaise === 0 ? (
          <p>You're settled up.</p>
        ) : (
          <p>{netPaise > 0 ? 'You are owed' : 'You owe'} {formatRupees(netPaise)}</p>
        )}
      </section>

      {entries.filter((e) => e.error).map((e) => (
        <p role="alert" key={e.backendId}>{e.error} (showing saved data for this account)</p>
      ))}

      {invitations.length > 0 && (
        <section>
          <h2>Invitations</h2>
          <ul>
            {invitations.map((inv) => {
              const key = inv.kind === 'email' ? inv.inviteId : inv.groupId;
              return (
                <li key={key}>
                  {inv.groupName} as {inv.role}, invited by {inv.invitedBy}
                  {' '}
                  <button type="button" disabled={respondBusy === key} onClick={() => respond(inv.backendId, inv, true)}>Accept</button>
                  <button type="button" disabled={respondBusy === key} onClick={() => respond(inv.backendId, inv, false)}>Decline</button>
                </li>
              );
            })}
          </ul>
          {respondError && <p role="alert">{respondError}</p>}
        </section>
      )}

      <section>
        <h2>Groups</h2>
        {groupEntries.length === 0 ? <p>You aren't in any groups yet.</p> : (
          <ul>
            {groupEntries.map((g) => (
              <li key={`${g.backendId}:${g.groupId}`}>
                <Link to={`/groups/${g.backendId}/${g.groupId}/balances`}>{g.name}</Link>
                {' — '}{g.role}{g.locked ? ' · Locked' : ''} · {g.expenseCount} expenses · {g.activeMembers} members · {formatRupees(g.spentPaise)} this cycle · your balance {formatRupees(g.myBalancePaise)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {FEATURE_FLAGS.personalLedger && billsDue > 0 && (
        <p><Link to="/bills">{billsDue} bill{billsDue === 1 ? '' : 's'} due</Link></p>
      )}

      {FEATURE_FLAGS.createGroup && (
        <p>
          <Link to="/create-group">Create or join another group</Link>
        </p>
      )}
    </main>
  );
}
