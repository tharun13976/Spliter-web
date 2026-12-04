/**
 * Group Balances tab (AGENT_BUILD_SPEC.md §8.2): cycle/spend summary, member balance rows (sign +
 * color + icon, never color alone), suggested transfers with editable part-payment and "Mark as
 * paid"/"Remind", and the admin "Close cycle" action with PIN confirmation.
 */
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { formatRupees, parseRupees } from '@/core/money';
import { canCloseCycle, canRecordPayment } from '@/core/permissions';
import { SpliterError } from '@/api/client';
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
  const { groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [closing, setClosing] = useState(false);

  const me = snapshot.balances.find((b) => b.userId === snapshot.me.userId);

  async function markPaid(fromId: string, toId: string, suggestedPaise: number) {
    const key = `${fromId}:${toId}`;
    const typed = amounts[key];
    const amountPaise = typed ? parseRupees(typed) : suggestedPaise;
    if (!amountPaise) { setActionError('Enter a valid amount'); return; }
    setBusyKey(key);
    setActionError(null);
    try {
      await client.call('recordPayment', {
        groupId, from: fromId, to: toId, amount: amountPaise / 100,
        date: new Date().toISOString().slice(0, 10),
      });
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't record that payment");
    } finally {
      setBusyKey(null);
    }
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
    <section>
      <p>
        Cycle started {snapshot.group.cycleStart} · {snapshot.group.cycleType}
        {snapshot.group.settlementDay != null && ` · settles on day ${snapshot.group.settlementDay}`}
      </p>
      <p>{snapshot.transactions.filter((t) => t.kind === 'EXPENSE').length} expenses this cycle</p>
      {me && (
        <p>
          Your balance: <BalanceSign paise={me.balancePaise} />
        </p>
      )}

      <h2>Members</h2>
      <ul>
        {snapshot.balances.map((b) => (
          <li key={b.userId}>
            {b.name} — paid {formatRupees(b.totalPaidPaise)}, share {formatRupees(b.totalSharePaise)}, balance <BalanceSign paise={b.balancePaise} />
          </li>
        ))}
      </ul>

      <h2>Suggested settle-ups</h2>
      {snapshot.suggestions.length === 0 && <p>Everyone is settled up.</p>}
      <ul>
        {snapshot.suggestions.map((s) => {
          const key = `${s.fromId}:${s.toId}`;
          return (
            <li key={key}>
              {s.from} owes {s.to} {formatRupees(s.paise)}
              {' '}
              <input
                aria-label={`Amount for ${s.from} to pay ${s.to}`}
                inputMode="decimal"
                placeholder={(s.paise / 100).toFixed(2)}
                value={amounts[key] ?? ''}
                onChange={(e) => setAmounts((prev) => ({ ...prev, [key]: e.target.value }))}
                style={{ width: '5em' }}
              />
              {canRecordPayment() && (
                <button type="button" disabled={busyKey === key} onClick={() => markPaid(s.fromId, s.toId, s.paise)}>
                  Mark as paid
                </button>
              )}
              <button type="button" onClick={() => remind(s.from, s.to, s.paise)}>Remind</button>
            </li>
          );
        })}
      </ul>

      {actionError && <p role="alert">{actionError}</p>}

      {canCloseCycle(ctx) && (
        <section>
          <h2>Close cycle</h2>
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
