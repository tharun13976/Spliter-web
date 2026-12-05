/**
 * Group Balances tab (AGENT_BUILD_SPEC.md §8.2): cycle/spend summary, member balance rows (sign +
 * color + icon, never color alone), suggested transfers with editable part-payment and "Mark as
 * paid"/"Remind", and the admin "Close cycle" action with PIN confirmation.
 */
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ArrowRight, CircleEqual } from 'lucide-react';
import { formatRupees, parseRupees } from '@/core/money';
import { canCloseCycle, canRecordPayment, canSeeSubs } from '@/core/permissions';
import { downloadIcs } from '@/core/ics';
import { perPersonShares } from '@/core/expenseQuery';
import { SpliterError } from '@/api/client';
import { isDemoBackend } from '@/features/demo';
import type { GroupOutletContext } from './GroupShell';

function BalanceSign({ paise }: { paise: number }) {
  if (paise === 0) return <span>Settled</span>;
  const positive = paise > 0;
  return (
    <span style={{ color: positive ? 'var(--color-positive, #16a34a)' : 'var(--color-negative, #dc2626)' }}>
      {positive ? '▲ +' : '▼ -'}
      {formatRupees(paise)}
    </span>
  );
}

export default function BalancesTab() {
  const { backendId, groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const demoMode = isDemoBackend(backendId);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ fromId: string; toId: string; from: string; to: string; suggested: number } | null>(null);
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNote, setPayNote] = useState('');
  const [payRef, setPayRef] = useState('');
  const [pin, setPin] = useState('');
  const [closing, setClosing] = useState(false);

  const me = snapshot.balances.find((b) => b.userId === snapshot.me.userId);
  const expenses = snapshot.transactions.filter((t) => t.kind === 'EXPENSE');
  const spentPaise = snapshot.settlement?.totalPaise ?? expenses.reduce((a, t) => a + t.amountPaise, 0);
  const rows = snapshot.balances.filter((b) => b.role !== 'Sub' || canSeeSubs(ctx));
  const leaders = [...rows].filter((b) => b.totalPaidPaise > 0).sort((a, b) => b.totalPaidPaise - a.totalPaidPaise).slice(0, 3);
  const settlementDue = snapshot.group.cycleType === 'MONTHLY' && snapshot.group.settlementDay != null && new Date().getDate() === snapshot.group.settlementDay;

  async function markPaid() {
    if (!paying) return;
    const key = `${paying.fromId}:${paying.toId}`;
    const typed = amounts[key];
    const amountPaise = typed ? parseRupees(typed) : paying.suggested;
    if (!amountPaise) { setActionError('Enter a valid amount'); return; }
    setBusyKey(key);
    setActionError(null);
    try {
      await client.call('recordPayment', {
        groupId, from: paying.fromId, to: paying.toId, amount: amountPaise / 100, date: payDate,
        ...(payNote.trim() ? { note: payNote.trim() } : {}),
        ...(payRef.trim() ? { paymentRef: payRef.trim(), paymentMode: 'ONLINE' as const } : {}),
      });
      setPaying(null); setPayNote(''); setPayRef('');
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't record that payment");
    } finally {
      setBusyKey(null);
    }
  }

  async function remindEveryone() {
    const owed = snapshot.suggestions.filter((s) => s.toId === snapshot.me.userId);
    const text = owed.map((s) => `Hi ${s.from}, a reminder to settle ₹${(s.paise / 100).toFixed(2)} with ${s.to} on Spliter.`).join('\n');
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch { /* cancelled, fall back to clipboard */ }
    }
    await navigator.clipboard?.writeText(text);
    setActionError('Reminder text copied to clipboard.');
  }

  async function remind(fromName: string, toName: string, paise: number) {
    const text = `Hi ${fromName}, a reminder to settle ₹${(paise / 100).toFixed(2)} with ${toName} on Spliter.`;
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch { /* user cancelled, fall through to clipboard */ }
    }
    await navigator.clipboard?.writeText(text);
    setActionError('Reminder text copied to clipboard.');
  }

  async function closeCycle() {
    if (!/^\d{4,8}$/.test(pin)) { setActionError('Enter the admin PIN'); return; }
    setClosing(true);
    setActionError(null);
    try {
      await client.call('closeCycle', { groupId, pin });
      setPin('');
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't close the cycle");
    } finally {
      setClosing(false);
    }
  }

  return (
    <section className="balances-page">
      {snapshot.group.locked && <p className="notice" role="status">🔒 The admin has locked this group. Entries can't be changed.</p>}
      {snapshot.group.cycleType === 'MONTHLY' && snapshot.group.settlementDay != null && (
        <button className="button button--quiet button--small" type="button" onClick={() => {
          const d = new Date(); d.setDate(snapshot.group.settlementDay as number);
          downloadIcs(`${snapshot.group.name}-settlement`, [{
            billId: `settle-${groupId}`, name: `Settle up: ${snapshot.group.name}`, dueDate: d.toISOString().slice(0, 10),
            repeat: 'MONTHLY', interval: 1, remindBeforeDays: [1],
          }]);
        }}>Add settlement day to calendar</button>
      )}
      {settlementDue && <p className="notice" role="status">Today is settlement day. Settle up and close the cycle.</p>}
      <div className="cycle-summary">
        <div>
          <p className="eyebrow">CYCLE {snapshot.group.cycleNo}</p>
          <p className="cycle-summary__date">Started {snapshot.group.cycleStart}</p>
          <p className="cycle-summary__spent">Spent {formatRupees(spentPaise)}</p>
        </div>
        <span className="cycle-summary__type">{snapshot.group.cycleType}{snapshot.group.settlementDay != null ? ` · day ${snapshot.group.settlementDay}` : ''}</span>
        <span className="cycle-summary__count">{expenses.length} expenses</span>
      </div>
      {me && (
        <div className="my-balance-panel">
          <span>Your balance</span>
          <strong><BalanceSign paise={me.balancePaise} /></strong>
          <small>{me.balancePaise > 0 ? 'The group owes you' : me.balancePaise < 0 ? 'You owe the group' : 'Everything is settled'}</small>
        </div>
      )}

      <div className="section-heading"><div><p className="eyebrow">THIS CYCLE</p><h2>Members</h2></div></div>
      <ul className="balance-member-list">
        {rows.map((b) => {
          const paidFor = expenses.filter((t) => t.paidBy === b.userId);
          const sharesIn = expenses.flatMap((t) => {
            const p = perPersonShares(t).find((s) => s.userId === b.userId);
            return p ? [{ t, paise: p.paise }] : [];
          });
          return (
            <li className="balance-member" key={b.userId}>
              <div className="balance-member__identity"><span className="avatar-mark">{b.name.trim().slice(0, 1).toUpperCase()}</span><strong>{b.name}</strong>{b.role === 'Sub' && <small> (sub)</small>}</div>
              <div className="balance-member__numbers"><span><small>Paid</small>{formatRupees(b.totalPaidPaise)}</span><span><small>Share</small>{formatRupees(b.totalSharePaise)}</span><span><small>Balance</small><BalanceSign paise={b.balancePaise} /></span></div>
              <details className="balance-member__details">
                <summary>Details</summary>
                <h3>Paid for</h3>
                <ul className="share-list">
                  {paidFor.length === 0 && <li>Nothing yet</li>}
                  {paidFor.map((t) => <li key={t.id}><span>{t.item || 'Expense'} · {t.date}</span><strong>{formatRupees(t.amountPaise)}</strong></li>)}
                </ul>
                <h3>Shares in</h3>
                <ul className="share-list">
                  {sharesIn.length === 0 && <li>Nothing yet</li>}
                  {sharesIn.map(({ t, paise }) => <li key={t.id}><span>{t.item || 'Expense'} · {t.date}</span><strong>{formatRupees(paise)}</strong></li>)}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
      {leaders.length > 1 && (
        <>
          <div className="section-heading"><div><p className="eyebrow">LEADERBOARD</p><h2>Who paid most</h2></div></div>
          <ol className="share-list">
            {leaders.map((b) => <li key={b.userId}><span>{b.name}</span><strong>{formatRupees(b.totalPaidPaise)}</strong></li>)}
          </ol>
        </>
      )}
      {snapshot.settlement && canSeeSubs(ctx) && snapshot.settlement.subTotalPaise > 0 && (
        <p className="muted">Sub-member spend {formatRupees(snapshot.settlement.subTotalPaise)} · pool {formatRupees(snapshot.settlement.poolPaise)}</p>
      )}

      <div className="section-heading"><div><p className="eyebrow">SUGGESTED TRANSFERS</p><h2>Settle up</h2></div></div>
      {snapshot.suggestions.length === 0 && <div className="empty-state"><CircleEqual size={22} aria-hidden="true" /><p>Everyone is settled up.</p></div>}
      <ul className="settle-list">
        {snapshot.suggestions.map((s) => {
          const key = `${s.fromId}:${s.toId}`;
          return (
            <li className="settle-card" key={key}>
              <div className="settle-card__route"><strong>{s.from}</strong><ArrowRight size={16} aria-hidden="true" /><strong>{s.to}</strong><span>owes {formatRupees(s.paise)}</span></div>
              <div className="settle-card__actions">
                {canRecordPayment() && (
                  <button className="button button--primary button--small" type="button" disabled={busyKey === key} onClick={() => { setPaying({ fromId: s.fromId, toId: s.toId, from: s.from, to: s.to, suggested: s.paise }); setPayDate(new Date().toISOString().slice(0, 10)); }}>
                    Mark as paid
                  </button>
                )}
                {!demoMode && <button className="button button--quiet button--small" type="button" onClick={() => remind(s.from, s.to, s.paise)}>Remind</button>}
              </div>
            </li>
          );
        })}
      </ul>

      {!demoMode && snapshot.suggestions.some((s) => s.toId === snapshot.me.userId) && (
        <button className="button button--quiet" type="button" onClick={remindEveryone}>Remind everyone who owes me</button>
      )}
      {paying && (
        <div className="sheet-backdrop" onClick={() => setPaying(null)}>
          <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="pay-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="pay-title">{paying.from} paid {paying.to}</h2>
            <label>Amount (₹)<input inputMode="decimal" placeholder={(paying.suggested / 100).toFixed(2)} value={amounts[`${paying.fromId}:${paying.toId}`] ?? ''} onChange={(e) => setAmounts((p) => ({ ...p, [`${paying.fromId}:${paying.toId}`]: e.target.value }))} /></label>
            <label>Date<input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} /></label>
            <label>Note (optional)<input value={payNote} maxLength={80} onChange={(e) => setPayNote(e.target.value)} /></label>
            <label>UPI / reference ID (optional)<input value={payRef} maxLength={40} onChange={(e) => setPayRef(e.target.value)} /></label>
            <footer className="sheet__actions">
              <button className="button button--primary" type="button" disabled={busyKey !== null} onClick={markPaid}>Record payment</button>
              <button className="button button--quiet" type="button" onClick={() => setPaying(null)}>Cancel</button>
            </footer>
          </section>
        </div>
      )}
      {actionError && <p role="alert">{actionError}</p>}

      {canCloseCycle(ctx) && (
        <section className="close-cycle-panel">
          <p className="eyebrow">ADMIN ACTION</p>
          <h2>Close cycle</h2>
          <p>Archive this cycle and start the next one.</p>
          <label htmlFor="close-cycle-pin">Admin PIN</label>
          <input id="close-cycle-pin" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          <button type="button" disabled={closing} onClick={closeCycle}>
            {closing ? 'Closing…' : 'Close cycle now'}
          </button>
        </section>
      )}
    </section>
  );
}
