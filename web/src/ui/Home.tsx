import { useEffect, useRef, useState, type FormEvent } from 'react';
import { setBillsDue } from '../billsBadge.ts';
import type { SpliterClient } from '../api/spliterClient.ts';
import { newRequestId } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { HomeResult, Snapshot } from '../api/spliter-api.d.ts';
import { formatRupees } from '../api/money.ts';
import { parseInvite } from '../api/invite.ts';
import { cacheKey } from '../store.ts';
import { Link, navigate } from '../router.tsx';
import { HelpTip, Notice, RefreshButton, Spinner, errMsg, useLoad } from './common.tsx';
import { ExpenseForm, type Prefill } from './ExpenseForm.tsx';

export function HomePage({ client, url }: { client: SpliterClient; url: string }) {
  const { data, error, loading, offline, updatedAt, reload } = useLoad<HomeResult>(cacheKey.home, () => call(client, 'home'), [client]);
  const [invite, setInvite] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const respond = async (groupId: string, accept: boolean) => {
    setInviteError(null);
    try { await call(client, 'respondInvitation', { groupId, accept }); reload(); } catch (e) { setInviteError(errMsg(e)); }
  };

  const billsDue = data?.billsDue;
  useEffect(() => { if (billsDue !== undefined) setBillsDue(billsDue); }, [billsDue]);

  if (!data) return <section className="card">{error ? <Notice kind="error">{error}</Notice> : <Spinner />}</section>;

  const youGet = data.groups.reduce((s, g) => s + Math.max(g.myBalancePaise, 0), 0);
  const youOwe = data.groups.reduce((s, g) => s + Math.max(-g.myBalancePaise, 0), 0);
  const day = new Date().getDate();
  const due = data.groups.filter(g => g.cycleType === 'MONTHLY' && g.settlementDay === day && g.myBalancePaise < 0);

  const join = (e: FormEvent) => {
    e.preventDefault();
    const p = parseInvite(invite);
    if (!p?.code) { setJoinError("That doesn't contain an invite code."); return; }
    navigate(`/join?u=${encodeURIComponent(p.url ?? url)}&c=${p.code}`);
  };

  return (
    <>
      {offline && <Notice kind="warn">You're offline. Showing the last saved data.</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      <RefreshButton onRefresh={reload} loading={loading} updatedAt={updatedAt} />
      {due.map(g => <Notice key={g.groupId} kind="warn">Settlement day is today in {g.name}: you owe {formatRupees(g.myBalancePaise)}.</Notice>)}
      {(data.billsDue ?? 0) > 0 && (
        <Notice kind="warn">{data.billsDue === 1 ? '1 bill is' : `${data.billsDue} bills are`} due today or overdue. <Link to="/personal">Open Bills</Link></Notice>
      )}
      {inviteError && <Notice kind="error">{inviteError}</Notice>}
      {(data.invitations ?? []).length > 0 && (
        <section className="card">
          <h2>Invitations</h2>
          <ul className="plain">
            {(data.invitations ?? []).map(i => (
              <li key={i.groupId}>
                <div><strong>{i.groupName}</strong> · {i.role === 'Sub' ? 'Sub-member' : i.role} · from {i.invitedBy}</div>
                <div className="row">
                  <button type="button" onClick={() => respond(i.groupId, true)}>Accept</button>
                  <button type="button" className="secondary" onClick={() => respond(i.groupId, false)}>Decline</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Across all your groups</h2>
        <div className="row between">
          <span className="good">You get {formatRupees(youGet)}</span>
          <span className="bad">You owe {formatRupees(youOwe)}</span>
        </div>
      </section>

      {data.groups.length === 0 && <p className="muted">You're not in any group yet. Join with an invite.</p>}
      {data.groups.map(g => (
        <Link key={g.groupId} to={`/group/${g.groupId}`} className="card group-card">
          <div className="row between">
            <strong>{g.name}{g.locked && ' 🔒'}</strong>
            <span className="muted small">{g.role}</span>
          </div>
          <div className="muted small">Spent {formatRupees(g.spentPaise)} · {g.expenseCount} expenses · {g.activeMembers} people</div>
          <div className={g.myBalancePaise > 0 ? 'good' : g.myBalancePaise < 0 ? 'bad' : 'muted'}>
            {g.myBalancePaise === 0 ? 'You are settled' : `You ${g.myBalancePaise > 0 ? 'get' : 'owe'} ${formatRupees(g.myBalancePaise)}`}
          </div>
        </Link>
      ))}

      <section className="card">
        {/* Create-group flow disabled on web for now: <Link to="/new" className="button">Create a group</Link> */}
        <form onSubmit={join}>
          <label>Join with an invite <HelpTip topic="inviteLink" />
            <textarea rows={2} value={invite} onChange={e => setInvite(e.target.value)} placeholder="Paste the invite link or code" />
          </label>
          {joinError && <Notice kind="error">{joinError}</Notice>}
          <button type="submit" className="secondary" disabled={!invite.trim()}>Join</button>
        </form>
      </section>
    </>
  );
}

export function NewGroupPage({ client, displayName }: { client: SpliterClient; displayName: string }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [cycleType, setCycleType] = useState<'MONTHLY' | 'TRIP'>('TRIP');
  const [day, setDay] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(newRequestId());
  const dayNum = Number(day);
  const valid = name.trim().length > 0 && /^\d{4,8}$/.test(pin) && (cycleType === 'TRIP' || (Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 28));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await call(client, 'createGroup', { groupName: name.trim(), pin, cycleType, ...(cycleType === 'MONTHLY' ? { settlementDay: dayNum } : {}), adminName: displayName, requestId: reqId.current });
      navigate(`/group/${r.groupId}`);
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>Create a group</h2>
      <form onSubmit={submit}>
        <label>Group name<input value={name} onChange={e => { setName(e.target.value); reqId.current = newRequestId(); }} maxLength={60} /></label>
        <label>Admin PIN (4-8 digits)
          <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={e => setPin(e.target.value)} />
        </label>
        <p className="muted small">You need the PIN to close a cycle. It is stored only as a hash.</p>
        <label>Settlement
          <select value={cycleType} onChange={e => setCycleType(e.target.value as 'MONTHLY' | 'TRIP')}>
            <option value="TRIP">Trip (settle when it ends)</option>
            <option value="MONTHLY">Monthly</option>
          </select>
        </label>
        {cycleType === 'MONTHLY' && <label>Day of month (1-28)<input inputMode="numeric" value={day} onChange={e => setDay(e.target.value)} /></label>}
        {error && <Notice kind="error">{error}</Notice>}
        <button type="submit" disabled={!valid || busy}>{busy ? 'Creating…' : 'Create group'}</button>
      </form>
    </section>
  );
}

/** Opened by an iOS Shortcut link like /add?amount=450&merchant=Zomato&ref=425012345678&date=2026-01-05 */
export function AddPage({ client, search }: { client: SpliterClient; search: string }) {
  const q = new URLSearchParams(search);
  const prefill: Prefill = { amount: q.get('amount') ?? undefined, merchant: q.get('merchant') ?? undefined, ref: q.get('ref') ?? undefined, date: q.get('date') ?? undefined };
  const { data: home, error } = useLoad<HomeResult>(cacheKey.home, () => call(client, 'home'), [client]);
  const [groupId, setGroupId] = useState('');
  const { data: snap, error: snapError } = useLoad<Snapshot | null>(null, async () => (groupId ? call(client, 'snapshot', { groupId }) : null), [client, groupId]);

  return (
    <>
      <header className="row between"><h1>Add a payment</h1><Link to="/">Cancel</Link></header>
      {(error || snapError) && <Notice kind="error">{error ?? snapError}</Notice>}
      {!home ? <Spinner /> : (
        <label>Group
          <select value={groupId} onChange={e => setGroupId(e.target.value)}>
            <option value="">Choose a group…</option>
            {home.groups.map(g => <option key={g.groupId} value={g.groupId}>{g.name}</option>)}
          </select>
        </label>
      )}
      {snap && groupId && snap.group.groupId === groupId && <ExpenseForm key={groupId} client={client} snapshot={snap} prefill={prefill} onSaved={() => navigate(`/group/${groupId}`)} />}
    </>
  );
}
