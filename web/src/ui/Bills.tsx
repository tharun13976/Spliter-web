import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { setBillsDue } from '../billsBadge.ts';
import type { SpliterClient } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { Bill, BillPayment, BillRepeat } from '../api/spliter-api.d.ts';
import { formatRupees, parseRupees } from '../api/money.ts';
import { HelpTip, Notice, Spinner, errMsg, today, useLoad } from './common.tsx';
import { Link } from '../router.tsx';
import { loadConsent } from '../consent.ts';
import { expenseCategories } from '../core/categories.ts';
import { billStatus, billsDueCount, groupBills, repeatLabel } from '../core/bills.ts';
import { buildIcs } from '../core/ics.ts';

const QUICK = ['Electricity', 'Milk', 'Newspaper', 'Wi-Fi', 'Rent', 'Water', 'Mobile', 'Gas', 'OTT'];
const REPEATS: BillRepeat[] = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const BEFORE = [0, 1, 2, 3, 7];

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'bill';

/** Bills tab inside Personal money. `gid` is the personal space. */
export function BillsTab({ client, gid }: { client: SpliterClient; gid: string }) {
  const bills = useLoad<{ bills: Bill[]; payments: BillPayment[] } | null>(null, () => call(client, 'listBills'), [client]);
  const [editing, setEditing] = useState<Partial<Bill> | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const remindersOn = loadConsent()?.optional?.billReminders === true;
  const t = today();

  const all = bills.data?.bills ?? [];
  const groups = useMemo(() => groupBills(all, t), [all, t]);
  const names = useMemo(() => new Map(all.map(b => [b.billId, b.name])), [all]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); bills.reload(); } catch (e) { setError(errMsg(e)); }
  };

  const loaded = bills.data !== null;
  const dueNow = billsDueCount(all, t);
  useEffect(() => { if (loaded) setBillsDue(dueNow); }, [loaded, dueNow]);

  if (!bills.data) return bills.error ? <Notice kind="error">{bills.error}</Notice> : <Spinner />;

  const due = billsDueCount(all, t);
  const card = (b: Bill) => {
    const st = billStatus(b.dueDate, t);
    return (
      <li key={b.billId} className="card">
        <div className="row between">
          <strong>{b.name}</strong>
          <span>{b.amountVaries ? 'Varies' : formatRupees(b.amountPaise)}</span>
        </div>
        <div className="muted small">
          {b.active ? <span className={st === 'overdue' ? 'bad' : ''}>{st === 'overdue' ? 'Overdue · ' : st === 'today' ? 'Due today · ' : ''}{b.dueDate}</span> : 'Paused'} · {repeatLabel(b.repeat, b.interval)}{b.category ? ` · ${b.category}` : ''}
        </div>
        <div className="row">
          {b.active && <button type="button" onClick={() => setPaying(b)}>Mark paid</button>}
          {b.active && <button type="button" className="secondary" onClick={() => { if (window.confirm(`Skip ${b.name} due ${b.dueDate}?`)) void act(() => call(client, 'skipBill', { billId: b.billId, dueDate: b.dueDate })); }}>Skip</button>}
          <button type="button" className="secondary" onClick={() => setEditing(b)}>Edit</button>
          <button type="button" className="secondary" onClick={() => void act(() => call(client, 'saveBill', { billId: b.billId, name: b.name, dueDate: b.dueDate, active: !b.active }))}>{b.active ? 'Pause' : 'Resume'}</button>
          {remindersOn && b.active && <button type="button" className="secondary" onClick={() => download(`${safeName(b.name)}.ics`, buildIcs([b]))}>Add to Calendar</button>}
          <button type="button" className="link" onClick={() => { if (window.confirm(`Delete ${b.name}?`)) void act(() => call(client, 'deleteBill', { billId: b.billId })); }}>Delete</button>
        </div>
      </li>
    );
  };

  const section = (title: string, list: Bill[], empty: string) => (
    <section>
      <h2>{title}</h2>
      {list.length === 0 ? <p className="muted">{empty}</p> : <ul className="plain">{list.map(card)}</ul>}
    </section>
  );

  return (
    <>
      <section className="card">
        <div className="row between">
          <h2>Bills <HelpTip topic="billReminders" /></h2>
          <button type="button" onClick={() => setEditing({ dueDate: t })}>Add bill</button>
        </div>
        {due > 0 && <Notice kind="warn">{due === 1 ? '1 bill is' : `${due} bills are`} due today or overdue.</Notice>}
        <p className="muted small">
          The web app can't send reminders by itself. {remindersOn
            ? 'Use Add to Calendar and your phone will remind you.'
            : <>Turn on <strong>Bill reminders</strong> in the <Link to="/privacy-center">Privacy center</Link> to get calendar files.</>}
        </p>
        {remindersOn && groups.soon.length + groups.later.length > 0 && (
          <button type="button" className="secondary" onClick={() => download('spliter-bills.ics', buildIcs(all))}>Add all bills to Calendar</button>
        )}
      </section>
      {error && <Notice kind="error">{error}</Notice>}
      {editing && <BillForm client={client} gid={gid} initial={editing} onDone={() => { setEditing(null); bills.reload(); }} onCancel={() => setEditing(null)} />}
      {paying && <PaySheet client={client} gid={gid} bill={paying} onDone={() => { setPaying(null); bills.reload(); }} onCancel={() => setPaying(null)} />}
      {section('Due soon', groups.soon, 'Nothing due in the next 7 days.')}
      {section('Later', groups.later, 'No other bills.')}
      {groups.paused.length > 0 && section('Paused', groups.paused, '')}
      <section>
        <button type="button" className="link" aria-expanded={showHistory} onClick={() => setShowHistory(s => !s)}>{showHistory ? 'Hide history' : 'Show history'}</button>
        {showHistory && (bills.data.payments.length === 0 ? <p className="muted">No history yet.</p> : (
          <ul className="plain">
            {bills.data.payments.map(p => (
              <li key={p.paymentId} className="row between">
                <span>{names.get(p.billId) ?? 'Deleted bill'} <span className="muted small">due {p.dueDate}</span></span>
                <span className={p.status === 'PAID' ? 'good' : 'muted'}>{p.status === 'PAID' ? `Paid ${formatRupees(p.amountPaise)}` : 'Skipped'}</span>
              </li>
            ))}
          </ul>
        ))}
      </section>
    </>
  );
}

function BillForm({ client, gid, initial, onDone, onCancel }: { client: SpliterClient; gid: string; initial: Partial<Bill>; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(initial.name ?? '');
  const [category, setCategory] = useState(initial.category ?? 'Other');
  const [amount, setAmount] = useState(initial.amountPaise ? String(initial.amountPaise / 100) : '');
  const [varies, setVaries] = useState(initial.amountVaries ?? false);
  const [due, setDue] = useState(initial.dueDate ?? today());
  const [repeat, setRepeat] = useState<BillRepeat>(initial.repeat ?? 'MONTHLY');
  const [interval, setInterval_] = useState(String(initial.interval ?? 1));
  const [time, setTime] = useState(initial.remindTime ?? '09:00');
  const [before, setBefore] = useState<number[]>(initial.remindBeforeDays ?? [1]);
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quick = (n: string) => { setName(n); if (n === 'Rent') setCategory('Rent'); if (n === 'Electricity') setCategory('Electricity'); if (n === 'Water') setCategory('Water'); if (n === 'Wi-Fi' || n === 'Mobile') setCategory('Internet & phone'); if (n === 'Milk' || n === 'Newspaper') setCategory('Milk & newspaper'); if (n === 'Gas') setCategory('Fuel'); if (n === 'OTT') setCategory('Entertainment'); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the bill a name.'); return; }
    let paise = 0;
    if (!varies && amount.trim()) {
      const p = parseRupees(amount);
      if (p === null) { setError('Enter an amount like 450 or 450.50.'); return; }
      paise = p;
    }
    const n = Number(interval);
    if (!Number.isInteger(n) || n < 1 || n > 365) { setError('"Every" must be a whole number from 1 to 365.'); return; }
    const m = /^(\d{1,2}):(\d{2})$/.exec(time);
    if (!m) { setError('Pick a reminder time.'); return; }
    setBusy(true); setError(null);
    try {
      await call(client, 'saveBill', {
        ...(initial.billId ? { billId: initial.billId } : {}),
        name: name.trim(), category, amountPaise: paise, amountVaries: varies, repeat, interval: repeat === 'NONE' ? 1 : n,
        dueDate: due, remindMinutes: Number(m[1]) * 60 + Number(m[2]), remindBeforeDays: before, defaultSpace: gid ? 'PERSONAL' : '', notes: notes.trim(),
        active: initial.active ?? true,
      });
      onDone();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>{initial.billId ? 'Edit bill' : 'New bill'}</h2>
      <form onSubmit={submit}>
        {!initial.billId && <div className="row" aria-label="Quick add">{QUICK.map(q => <button key={q} type="button" className="secondary" onClick={() => quick(q)}>{q}</button>)}</div>}
        <label>Name<input value={name} onChange={e => setName(e.target.value)} maxLength={60} /></label>
        <label>Category<select value={category} onChange={e => setCategory(e.target.value)}>{expenseCategories().map(c => <option key={c}>{c}</option>)}</select></label>
        <label><input type="checkbox" checked={varies} onChange={e => setVaries(e.target.checked)} /> Amount varies each time</label>
        {!varies && <label>Typical amount (₹)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>}
        <label>{initial.billId ? 'Next due date' : 'First due date'}<input type="date" value={due} onChange={e => setDue(e.target.value)} required /></label>
        <label>Repeats<select value={repeat} onChange={e => setRepeat(e.target.value as BillRepeat)}>{REPEATS.map(r => <option key={r} value={r}>{r === 'NONE' ? 'Never' : r[0] + r.slice(1).toLowerCase()}</option>)}</select></label>
        {repeat !== 'NONE' && <label>Every<input inputMode="numeric" value={interval} onChange={e => setInterval_(e.target.value)} /></label>}
        <label>Reminder time<input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
        <fieldset>
          <legend>Remind me</legend>
          {BEFORE.map(d => (
            <label key={d}><input type="checkbox" checked={before.includes(d)} onChange={e => setBefore(e.target.checked ? [...before, d].sort((a, b) => a - b) : before.filter(x => x !== d))} /> {d === 0 ? 'On the day' : `${d} day${d > 1 ? 's' : ''} before`}</label>
          ))}
        </fieldset>
        <label>Notes<input value={notes} onChange={e => setNotes(e.target.value)} maxLength={200} /></label>
        {error && <Notice kind="error">{error}</Notice>}
        <div className="row">
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function PaySheet({ client, gid, bill, onDone, onCancel }: { client: SpliterClient; gid: string; bill: Bill; onDone: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(bill.amountVaries || !bill.amountPaise ? '' : String(bill.amountPaise / 100));
  const [paidOn, setPaidOn] = useState(today());
  const [add, setAdd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const paise = parseRupees(amount);
    if (paise === null) { setError('Enter the amount you paid.'); return; }
    setBusy(true); setError(null);
    try {
      await call(client, 'markBillPaid', { billId: bill.billId, dueDate: bill.dueDate, amountPaise: paise, paidOn, ...(add ? { spaceKind: 'PERSONAL' as const, groupId: gid } : {}) });
      onDone();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <section className="card" role="dialog" aria-label={`Mark ${bill.name} paid`}>
      <h2>Mark {bill.name} paid</h2>
      <form onSubmit={submit}>
        <label>Amount paid (₹)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} autoFocus /></label>
        <label>Paid on<input type="date" value={paidOn} onChange={e => setPaidOn(e.target.value)} /></label>
        <label><input type="checkbox" checked={add} onChange={e => setAdd(e.target.checked)} /> Add it to my personal money as an expense</label>
        {error && <Notice kind="error">{error}</Notice>}
        <div className="row">
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Mark paid'}</button>
          <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}
