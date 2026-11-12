import { useMemo, useState } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { newRequestId } from '../api/spliterClient.ts';
import { call, callIn } from '../api/typed.ts';
import type { HomeResult, Snapshot, Txn } from '../api/spliter-api.d.ts';
import { formatRupees, parseRupees } from '../api/money.ts';
import { Notice, errMsg, today } from './common.tsx';
import { parseAny, type ParsedMessage } from '../core/messages.ts';
import { afterRefund, refundCandidates, suggestMember } from '../core/moneyIn.ts';
import { expenseCategories, incomeCategories } from '../core/categories.ts';
import { ExpenseForm } from './ExpenseForm.tsx';

type Status = 'review' | 'added' | 'skipped';
interface Item extends ParsedMessage { id: string; status: Status; note?: string }
type Filter = Status | 'all';
type Dir = 'all' | 'IN' | 'OUT';

/** Items live in memory for this visit only. Only parsed fields are kept, never the message text. */
export function PaymentsTab({ client, snap, onChanged }: { client: SpliterClient; snap: Snapshot; onChanged: () => void }) {
  const [text, setText] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<Filter>('review');
  const [dir, setDir] = useState<Dir>('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'info' | 'warn' | 'error'; text: string } | null>(null);

  const knownRefs = useMemo(() => new Set(snap.transactions.map(t => t.paymentRef).filter(Boolean)), [snap.transactions]);
  const nameOf = (id: string) => snap.members.find(m => m.userId === id)?.name ?? id;

  const read = (raw: string) => {
    const r = parseAny(raw, { nowMs: Date.now() });
    if (!r) { setMsg({ kind: 'warn', text: "That doesn't look like a completed payment (OTPs, requests, failures and offers are ignored)." }); return; }
    if (r.key && items.some(i => i.key === r.key)) { setMsg({ kind: 'info', text: 'You already added that message.' }); return; }
    const dup = r.ref && knownRefs.has(r.ref);
    setItems(l => [{ ...r, id: newRequestId(), status: 'review' }, ...l]);
    setText('');
    setStatus('review');
    setMsg(dup ? { kind: 'warn', text: 'A payment with this UPI reference is already saved in this group. Check before adding it again.' } : null);
  };
  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); setText(t); read(t); } catch { setMsg({ kind: 'warn', text: 'Paste is blocked here. Long-press in the box and choose Paste.' }); }
  };
  const patch = (id: string, p: Partial<Item>) => setItems(l => l.map(i => (i.id === id ? { ...i, ...p } : i)));

  const shown = items.filter(i => (status === 'all' || i.status === status) && (dir === 'all' || i.direction === dir)
    && (!q || ((i.counterparty ?? '') + (i.ref ?? '')).toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <section className="card">
        <h2>Payments</h2>
        <p className="muted small">Messages and screenshots you paste are read in your browser only. Nothing is uploaded. Only what you confirm (amount, date, your note and the UPI reference) is saved to the sheet.</p>
        <textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Paste a bank or UPI message (money in or out)" aria-label="Payment message" />
        <div className="row">
          <button type="button" className="secondary" onClick={paste}>Paste from clipboard</button>
          <button type="button" disabled={!text.trim()} onClick={() => read(text)}>Read message</button>
        </div>
        <p className="muted small">On iPhone, touch and hold text in a screenshot, choose Copy, then paste it here.</p>
        {msg && <Notice kind={msg.kind === 'info' ? undefined : msg.kind}>{msg.text}</Notice>}
      </section>

      <section className="card">
        <div className="row">
          {(['review', 'added', 'skipped', 'all'] as Filter[]).map(s => (
            <button key={s} type="button" className={status === s ? '' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>{{ review: 'To review', added: 'Added', skipped: 'Skipped', all: 'All' }[s]}</button>
          ))}
        </div>
        <div className="row">
          {(['all', 'OUT', 'IN'] as Dir[]).map(d => (
            <button key={d} type="button" className={dir === d ? '' : 'secondary'} aria-pressed={dir === d} onClick={() => setDir(d)}>{{ all: 'All', OUT: 'Money out', IN: 'Money in' }[d]}</button>
          ))}
        </div>
        <input type="search" placeholder="Search" aria-label="Search payments" value={q} onChange={e => setQ(e.target.value)} />
        {shown.length === 0 && <p className="muted">{items.length === 0 ? 'Paste a message above to start.' : 'Nothing here.'}</p>}
        <ul className="plain">
          {shown.map(i => (
            <li key={i.id}>
              <div className="row between">
                <strong>{i.counterparty ?? (i.direction === 'IN' ? 'Money received' : 'Payment')}</strong>
                <span className={i.direction === 'IN' ? 'good' : 'bad'}>{i.direction === 'IN' ? '+' : '−'}{formatRupees(i.amountPaise)}</span>
              </div>
              <div className="muted small">{i.date ?? 'today'}{i.ref && ` · UPI ${i.ref}`}{i.status !== 'review' && ` · ${i.status}${i.note ? ` (${i.note})` : ''}`}</div>
              {i.status === 'review' && (
                <div className="row">
                  <button type="button" onClick={() => setOpenId(openId === i.id ? null : i.id)}>{openId === i.id ? 'Close' : i.direction === 'IN' ? 'Record…' : 'Add…'}</button>
                  <button type="button" className="secondary" onClick={() => patch(i.id, { status: 'skipped' })}>Skip</button>
                </div>
              )}
              {i.status === 'skipped' && <button type="button" className="secondary" onClick={() => patch(i.id, { status: 'review' })}>Undo skip</button>}
              {openId === i.id && i.status === 'review' && (
                <Actions client={client} snap={snap} item={i} nameOf={nameOf}
                  onDone={note => { patch(i.id, { status: 'added', note }); setOpenId(null); onChanged(); }} />
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

type Mode = 'settle' | 'refund' | 'income' | 'expense' | 'personal';

function Actions({ client, snap, item, nameOf, onDone }: { client: SpliterClient; snap: Snapshot; item: Item; nameOf: (id: string) => string; onDone: (note: string) => void }) {
  const incoming = item.direction === 'IN';
  const modes: { id: Mode; label: string }[] = incoming
    ? [{ id: 'settle', label: 'Settlement' }, { id: 'refund', label: 'Refund' }, { id: 'income', label: 'Personal income' }]
    : [{ id: 'expense', label: 'Add as expense' }, { id: 'settle', label: 'Settle up' }, { id: 'personal', label: 'Personal' }];
  const [mode, setMode] = useState<Mode>(modes[0].id);
  return (
    <div className="card">
      <div className="row">
        {modes.map(m => <button key={m.id} type="button" className={mode === m.id ? '' : 'secondary'} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
      </div>
      {mode === 'settle' && <Settle client={client} snap={snap} item={item} onDone={onDone} />}
      {mode === 'refund' && <Refund client={client} snap={snap} item={item} nameOf={nameOf} onDone={onDone} />}
      {(mode === 'income' || mode === 'personal') && <Personal client={client} item={item} income={mode === 'income'} onDone={onDone} />}
      {mode === 'expense' && (
        <ExpenseForm client={client} snapshot={snap} prefill={{ amount: (item.amountPaise / 100).toFixed(2), merchant: item.counterparty ?? undefined, ref: item.ref ?? undefined, date: item.date ?? undefined }} onSaved={() => onDone('expense')} />
      )}
    </div>
  );
}

function useSave(onDone: (n: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reqId] = useState(() => newRequestId());
  const run = async (note: string, fn: (requestId: string) => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(reqId); onDone(note); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };
  return { busy, error, run };
}

function Settle({ client, snap, item, onDone }: { client: SpliterClient; snap: Snapshot; item: Item; onDone: (n: string) => void }) {
  const incoming = item.direction === 'IN';
  const me = snap.me.userId;
  const others = snap.members.filter(m => m.status === 'Active' && m.userId !== me);
  const suggested = suggestMember(item.direction, me, snap.members, snap.suggestions, item.amountPaise, item.counterparty);
  const [who, setWho] = useState(suggested ?? '');
  const [amount, setAmount] = useState((item.amountPaise / 100).toFixed(2));
  const [note, setNote] = useState('');
  const { busy, error, run } = useSave(onDone);
  const paise = parseRupees(amount);
  const ok = !!who && paise !== null && paise > 0;
  return (
    <>
      <label>{incoming ? 'Who paid you?' : 'Who did you pay?'}
        <select value={who} onChange={e => setWho(e.target.value)}>
          <option value="">Choose…</option>
          {others.map(m => <option key={m.userId} value={m.userId}>{m.name}{m.userId === suggested ? ' ✨' : ''}</option>)}
        </select>
      </label>
      {suggested && who === suggested && <p className="muted small">✨ Likely match. Change it if that's wrong.</p>}
      <label>Amount (₹) <span className="muted small">(lower it for a part-payment)</span><input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <label>Why? (optional)<input value={note} onChange={e => setNote(e.target.value)} /></label>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" disabled={!ok || busy} onClick={() => run('settlement', requestId => call(client, 'recordPayment', {
        groupId: snap.group.groupId, from: incoming ? who : me, to: incoming ? me : who, amount: paise! / 100, date: item.date ?? today(),
        note: note.trim() || undefined, paymentRef: item.ref ?? undefined, paymentMode: item.ref ? 'ONLINE' : 'MANUAL', requestId,
      }))}>Record payment</button>
    </>
  );
}

function Refund({ client, snap, item, nameOf, onDone }: { client: SpliterClient; snap: Snapshot; item: Item; nameOf: (id: string) => string; onDone: (n: string) => void }) {
  const me = snap.me;
  const editable = (t: Txn) => ((t.createdBy === me.userId || t.paidBy === me.userId) ? true : me.role === 'Admin' || me.role === 'Manager');
  const list = useMemo(() => refundCandidates(snap.transactions.filter(editable), item.counterparty, item.amountPaise), [snap.transactions]);
  const [pick, setPick] = useState('');
  const { busy, error, run } = useSave(onDone);
  const t = list.find(x => x.id === pick);
  const after = t ? afterRefund(t, item.amountPaise) : null;
  const locked = snap.group.locked && me.role !== 'Admin' && me.role !== 'Manager';
  return (
    <>
      {locked && <Notice kind="warn">The group is locked, so expenses can't be changed.</Notice>}
      {list.length === 0 && <p className="muted">No expense in this cycle is bigger than the refund, so there is nothing to reduce.</p>}
      <label>Which expense was refunded?
        <select value={pick} onChange={e => setPick(e.target.value)}>
          <option value="">Choose…</option>
          {list.map(x => <option key={x.id} value={x.id}>{x.date} · {x.item} · {formatRupees(x.amountPaise)}</option>)}
        </select>
      </label>
      {t && after && <p className="muted small">"{t.item}" goes from {formatRupees(t.amountPaise)} to {formatRupees(after.amountPaise)}. Paid by {nameOf(t.paidBy)}; shares change in proportion.</p>}
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" disabled={!t || !after || busy || locked} onClick={() => run('refund', requestId => call(client, 'updateExpense', {
        groupId: snap.group.groupId, transactionId: t!.id, date: t!.date, item: t!.item, amount: after!.amountPaise / 100, paidBy: t!.paidBy, splitAmong: t!.splitAmong,
        splitType: t!.splitType, splitValues: after!.splitValues, category: t!.category, paymentMode: t!.paymentMode, paymentApp: t!.paymentApp,
        paymentAppName: t!.paymentAppName, paymentRef: t!.paymentRef, payee: t!.payee, entrySource: t!.entrySource, verified: t!.verified, requestId,
      }))}>Apply refund</button>
    </>
  );
}

function Personal({ client, item, income, onDone }: { client: SpliterClient; item: Item; income: boolean; onDone: (n: string) => void }) {
  const cats = income ? incomeCategories() : expenseCategories();
  const [category, setCategory] = useState(cats[0]);
  const [note, setNote] = useState(item.counterparty ?? '');
  const { busy, error, run } = useSave(onDone);
  return (
    <>
      <label>Category<select value={category} onChange={e => setCategory(e.target.value)}>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Why?<input value={note} onChange={e => setNote(e.target.value)} placeholder={income ? 'e.g. October salary' : 'e.g. Lunch'} /></label>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" disabled={!note.trim() || busy} onClick={() => run('personal', async requestId => {
        const home = await call(client, 'home');
        const space = home.groups.find((g: HomeResult['groups'][number]) => g.kind === 'PERSONAL');
        if (!space) throw new Error('No personal space on this sheet yet. Create it in the Android app first.');
        const snap = await call(client, 'snapshot', { groupId: space.groupId });
        await callIn(client, space.groupId, 'addExpense', {
          date: item.date ?? today(), item: note.trim(), amount: item.amountPaise / 100, paidBy: snap.me.userId, splitAmong: [snap.me.userId],
          category, entryType: income ? 'Income' : 'Expense', paymentRef: item.ref ?? '', paymentMode: item.ref ? 'ONLINE' : 'MANUAL', entrySource: 'SMS', requestId,
        });
      })}>{income ? 'Save as income' : 'Save to personal'}</button>
    </>
  );
}
