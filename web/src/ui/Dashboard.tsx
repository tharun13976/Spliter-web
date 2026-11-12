import { useMemo, useState } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { Snapshot } from '../api/spliter-api.d.ts';
import { formatRupees, parseRupees } from '../api/money.ts';
import { navigate } from '../router.tsx';
import { Notice, errMsg } from './common.tsx';
import { applySubAmounts } from '../core/subshares.ts';

type SortBy = 'paid' | 'balance' | 'name';

/** Whole days from today to the next settlement day (MONTHLY groups only). */
export function daysToSettlement(day: number | null, now = new Date()): number | null {
  if (day == null) return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(start.getFullYear(), start.getMonth(), day);
  if (next < start) next = new Date(start.getFullYear(), start.getMonth() + 1, day);
  return Math.round((next.getTime() - start.getTime()) / 86400000);
}

export const expensesLink = (groupId: string, payer?: string) =>
  `/group/${encodeURIComponent(groupId)}?tab=expenses${payer ? `&payer=${encodeURIComponent(payer)}` : ''}`;

export function Dashboard({ snap }: { snap: Snapshot }) {
  const [sort, setSort] = useState<SortBy>('paid');
  const g = snap.group;
  const regular = snap.balances.filter(b => b.role !== 'Sub');
  const total = snap.settlement?.totalPaise ?? snap.balances.reduce((s, b) => s + b.totalPaidPaise, 0);
  const mine = snap.balances.find(b => b.userId === snap.me.userId);
  const myBal = mine?.balancePaise ?? 0;
  const days = g.cycleType === 'MONTHLY' ? daysToSettlement(g.settlementDay) : null;

  const rows = useMemo(() => {
    const r = [...regular];
    if (sort === 'paid') r.sort((a, b) => b.totalPaidPaise - a.totalPaidPaise || a.name.localeCompare(b.name));
    else if (sort === 'balance') r.sort((a, b) => b.balancePaise - a.balancePaise || a.name.localeCompare(b.name));
    else r.sort((a, b) => a.name.localeCompare(b.name));
    return r;
  }, [regular, sort]);

  const topPayer = [...regular].sort((a, b) => b.totalPaidPaise - a.totalPaidPaise)[0];
  const topPaid = topPayer?.totalPaidPaise ?? 0;
  const maxPaid = Math.max(topPaid, 1);
  const subTotal = snap.settlement?.subTotalPaise ?? 0;
  const subCount = snap.balances.filter(b => b.role === 'Sub').length;

  return (
    <>
      <section className="card hero">
        <div className="stats">
          <div><div className="muted small">Total spent</div><strong className="money">{formatRupees(total)}</strong></div>
          <div>
            <div className="muted small">My balance</div>
            <strong className={`money ${myBal > 0 ? 'good' : myBal < 0 ? 'bad' : 'muted'}`}>{myBal === 0 ? 'settled' : `${myBal > 0 ? '+' : '−'}${formatRupees(myBal)}`}</strong>
          </div>
          {days !== null && <div><div className="muted small">Settlement</div><strong>{days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}</strong></div>}
          {topPayer && topPaid > 0 && <div><div className="muted small">Top payer</div><strong>👑 {topPayer.name}</strong></div>}
        </div>
        {subCount > 0 && (subTotal > 0
          ? <p className="muted small">Includes {formatRupees(subTotal)} for {subCount} sub-member{subCount === 1 ? '' : 's'}</p>
          : <p className="muted small">Admin hasn't set sub-member amounts yet</p>)}
      </section>

      <section className="card">
        <div className="row between">
          <h2>Leaderboard</h2>
          <select value={sort} onChange={e => setSort(e.target.value as SortBy)} aria-label="Sort leaderboard">
            <option value="paid">Paid</option>
            <option value="balance">Balance</option>
            <option value="name">Name</option>
          </select>
        </div>
        {rows.length === 0 && <p className="muted">No members yet.</p>}
        <ul className="plain leaderboard">
          {rows.map(b => (
            <li key={b.userId}>
              <button type="button" className="lb-row" onClick={() => navigate(expensesLink(g.groupId, b.userId))} aria-label={`Show expenses paid by ${b.name}`}>
                <span className="row between">
                  <span>{b.userId === topPayer?.userId && topPaid > 0 ? '👑 ' : ''}{b.name}</span>
                  <span>
                    <strong>{formatRupees(b.totalPaidPaise)}</strong>{' '}
                    <span className={b.balancePaise > 0 ? 'good' : b.balancePaise < 0 ? 'bad' : 'muted'}>
                      {b.balancePaise === 0 ? 'settled' : `${b.balancePaise > 0 ? '+' : '−'}${formatRupees(b.balancePaise)}`}
                    </span>
                  </span>
                </span>
                <span className="lb-bar" aria-hidden="true"><span style={{ width: `${Math.round((b.totalPaidPaise / maxPaid) * 100)}%` }} /></span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted small">Tap a person to see what they paid.</p>
      </section>
    </>
  );
}

/** Admin only: set each sub-member's fixed amount, see everyone's new share live, then save. */
export function SettlementCard({ client, snap, onChanged }: { client: SpliterClient; snap: Snapshot; onChanged: () => void }) {
  const subs = snap.members.filter(m => m.role === 'Sub' && m.status === 'Active');
  const saved = (id: string) => snap.balances.find(b => b.userId === id)?.fixedPaise ?? 0;
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(subs.map(s => [s.userId, saved(s.userId) ? String(saved(s.userId) / 100) : ''])));
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => {
    const out: Record<string, number> = {};
    let bad = false;
    for (const s of subs) {
      const t = (text[s.userId] ?? '').trim();
      if (t === '') { out[s.userId] = 0; continue; }
      const p = parseRupees(t);
      if (p === null) bad = true; else out[s.userId] = p;
    }
    return { out, bad };
  }, [text, subs]);

  const preview = useMemo(() => applySubAmounts(
    snap.members.map(m => ({ userId: m.userId, name: m.name, status: m.status, role: m.role })),
    snap.transactions, parsed.out), [snap, parsed.out]);

  if (subs.length === 0) return null;
  const nameOf = (id: string) => snap.members.find(m => m.userId === id)?.name ?? id;
  const sumFixed = Object.values(parsed.out).reduce((a, b) => a + b, 0);
  const tooHigh = sumFixed > preview.settlement.totalPaise;
  const changed = subs.filter(s => parsed.out[s.userId] !== saved(s.userId));

  const save = async () => {
    setBusy(true); setError(null); setMsg(null);
    try {
      for (const s of changed) await call(client, 'setSubAmount', { groupId: snap.group.groupId, targetUserId: s.userId, amountPaise: parsed.out[s.userId] });
      setMsg('Sub-member amounts saved'); onChanged();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>Sub-member amounts</h2>
      <p className="muted small">Each sub-member pays a fixed amount. The rest is shared by the other members.</p>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice>{msg}</Notice>}
      {subs.map(s => (
        <label key={s.userId}>{s.name} (₹)
          <input inputMode="decimal" value={text[s.userId] ?? ''} onChange={e => setText({ ...text, [s.userId]: e.target.value })} placeholder="0" />
        </label>
      ))}
      {parsed.bad && <Notice kind="error">Enter amounts like 3000 or 3000.50.</Notice>}
      {tooHigh && <Notice kind="warn">The amounts are more than the total spent. The last ones will be reduced.</Notice>}
      <p><strong>Pool for members: {formatRupees(preview.settlement.poolPaise)} of {formatRupees(preview.settlement.totalPaise)}</strong></p>
      <ul className="plain">
        {preview.balances.map(b => (
          <li key={b.userId} className="row between">
            <span>{nameOf(b.userId)}{b.role === 'Sub' ? ' (sub)' : ''}</span>
            <span>share {formatRupees(b.sharePaise)} · <span className={b.balancePaise > 0 ? 'good' : b.balancePaise < 0 ? 'bad' : 'muted'}>{b.balancePaise === 0 ? 'settled' : `${b.balancePaise > 0 ? '+' : '−'}${formatRupees(b.balancePaise)}`}</span></span>
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy || parsed.bad || changed.length === 0} onClick={save}>{busy ? 'Saving…' : 'Save amounts'}</button>
    </section>
  );
}
