/**
 * Home (AGENT_BUILD_SPEC.md §8.1): cross-group total, one card per real SHARED group across every
 * signed-in backend, invitation cards, and the due-bill count. PERSONAL Ledger groups are excluded
 * from cards and totals. A failed backend only loses its own numbers, never the others'.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleEqual, LockKeyhole, RefreshCw, UsersRound } from 'lucide-react';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { formatRupees } from '@/core/money';
import { SpliterError, clientRegistry } from '@/api/client';
import { useSessionStore } from '@/store/session';
import { emitSessionEnded } from '@/store/authEvents';
import { useHomeData } from './useHomeData';
import { isDemoBackend } from '@/features/demo';

export default function HomePage() {
  const { entries, loading, refresh } = useHomeData();
  const sessions = useSessionStore((s) => s.sessions);
  const [respondBusy, setRespondBusy] = useState<string | null>(null);
  const [respondError, setRespondError] = useState<string | null>(null);

  const groupEntries = entries.flatMap((e) =>
    (e.result?.groups ?? []).filter((g) => g.kind === 'GROUP').map((g) => ({ ...g, backendId: e.backendId })),
  );
  const realGroupEntries = groupEntries.filter((g) => !isDemoBackend(g.backendId));
  const netPaise = realGroupEntries.reduce((a, g) => a + g.myBalancePaise, 0);
  const billsDue = entries.filter((e) => !isDemoBackend(e.backendId)).reduce((a, e) => a + (e.result?.billsDue ?? 0), 0);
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
    <main className="home-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">YOUR SHARED SPACES</p>
          <h1>Home</h1>
          <p className="page-heading__subtitle">A clear view of what’s moving across your groups.</p>
        </div>
        <button className="button button--quiet" type="button" onClick={refresh} disabled={loading}>
          <RefreshCw size={17} className={loading ? 'icon-spin' : ''} aria-hidden="true" />
          {loading ? 'Refreshing' : 'Refresh'}
        </button>
      </header>

      <section className="balance-hero" aria-labelledby="shared-balance-heading">
        <div className="balance-hero__copy">
          <p className="eyebrow">NET POSITION</p>
          <h2 id="shared-balance-heading">Across your groups</h2>
          {realGroupEntries.length === 0 ? (
            <p className="balance-hero__status">{groupEntries.length > 0 ? 'Demo totals stay separate.' : 'Your groups will appear here.'}</p>
          ) : netPaise === 0 ? (
            <p className="balance-hero__status"><CircleEqual size={18} aria-hidden="true" />You’re settled up</p>
          ) : (
            <p className="balance-hero__status">
              {netPaise > 0 ? <ArrowDownRight size={19} aria-hidden="true" /> : <ArrowUpRight size={19} aria-hidden="true" />}
              {netPaise > 0 ? 'You are owed' : 'You owe'}
              <strong>{formatRupees(Math.abs(netPaise))}</strong>
            </p>
          )}
        </div>
        <div className="balance-hero__count">
          <span>{realGroupEntries.length}</span>
          <span>{realGroupEntries.length === 1 ? 'group' : 'groups'}</span>
        </div>
      </section>

      {entries.filter((e) => e.error).map((e) => (
        <p role="alert" key={e.backendId}>{e.error} (showing saved data for this account)</p>
      ))}

      {invitations.length > 0 && (
        <section className="home-section">
          <div className="section-heading"><div><p className="eyebrow">WAITING FOR YOU</p><h2>Invitations</h2></div></div>
          <ul className="invitation-list">
            {invitations.map((inv) => {
              const key = inv.kind === 'email' ? inv.inviteId : inv.groupId;
              return (
                <li className="invitation-card" key={key}>
                  <div><strong>{inv.groupName}</strong><span>Invited by {inv.invitedBy} · {inv.role}</span></div>
                  <div className="invitation-card__actions">
                    <button className="button button--primary button--small" type="button" disabled={respondBusy === key} onClick={() => respond(inv.backendId, inv, true)}>Accept</button>
                    <button className="button button--quiet button--small" type="button" disabled={respondBusy === key} onClick={() => respond(inv.backendId, inv, false)}>Decline</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {respondError && <p role="alert">{respondError}</p>}
        </section>
      )}

      <section className="home-section">
        <div className="section-heading">
          <div><p className="eyebrow">SHARED SPACES</p><h2>Groups</h2></div>
          <Link className="text-link" to={FEATURE_FLAGS.createGroup ? '/create-group' : '/join'}>{FEATURE_FLAGS.createGroup ? 'Add a group' : 'Join a group'} <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        {groupEntries.length === 0 ? <div className="empty-state"><UsersRound size={24} aria-hidden="true" /><p>You aren’t in any groups yet.</p></div> : (
          <ul className="group-grid">
            {groupEntries.map((g) => (
              <li className="group-card" key={`${g.backendId}:${g.groupId}`}>
                <div className="group-card__topline">
                  <span className="group-card__role">{g.role}</span>
                  {g.locked && <span className="status-label"><LockKeyhole size={13} aria-hidden="true" />Locked</span>}
                </div>
                <Link className="group-card__title" to={`/groups/${g.backendId}/${g.groupId}/balances`}>
                  {g.name}<ArrowRight size={18} aria-hidden="true" />
                </Link>
                <div className="group-card__stats">
                  <div><span>Spent this cycle</span><strong>{formatRupees(g.spentPaise)}</strong></div>
                  <div><span>Expenses</span><strong>{g.expenseCount}</strong></div>
                  <div><span>Members</span><strong>{g.activeMembers}</strong></div>
                </div>
                <div className="group-card__balance"><span>Your balance</span><strong className={g.myBalancePaise < 0 ? 'amount-negative' : g.myBalancePaise > 0 ? 'amount-positive' : ''}>{formatRupees(g.myBalancePaise)}</strong></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {FEATURE_FLAGS.personalLedger && billsDue > 0 && (
        <Link className="due-bills-banner" to="/bills">
          <span className="due-bills-banner__count">{billsDue}</span>
          <span><strong>{billsDue} bill{billsDue === 1 ? '' : 's'} due</strong><small>Review your upcoming payments</small></span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      )}
    </main>
  );
}
