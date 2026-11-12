import { useEffect, useRef, useState } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { newRequestId } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { SplitType, Snapshot, Txn } from '../api/spliter-api.d.ts';
import { formatRupees, parseRupees, shares } from '../api/money.ts';
import { parseDebit } from '../sms.ts';
import { Notice, errMsg, today } from './common.tsx';

export interface Prefill { amount?: string; merchant?: string; ref?: string; date?: string }

const TYPES: { id: SplitType; label: string; hint: string }[] = [
  { id: 'EQUAL', label: 'Equally', hint: '' },
  { id: 'EXACT', label: 'Exact amounts (₹)', hint: 'Amounts must add up to the total.' },
  { id: 'PERCENT', label: 'Percentages', hint: 'Percentages must add up to 100.' },
  { id: 'SHARES', label: 'Shares', hint: 'e.g. 2 shares vs 1 share.' },
];

export function ExpenseForm({ client, snapshot, editing, prefill, onSaved }: {
  client: SpliterClient; snapshot: Snapshot; editing?: Txn; prefill?: Prefill; onSaved: () => void;
}) {
  const members = snapshot.members.filter(m => m.status === 'Active' || (editing && (editing.splitAmong.includes(m.userId) || editing.paidBy === m.userId)));
  const nameOf = (id: string) => snapshot.members.find(m => m.userId === id)?.name ?? id;

  const [item, setItem] = useState(editing?.item ?? prefill?.merchant ?? '');
  const [amountText, setAmountText] = useState(editing ? (editing.amountPaise / 100).toFixed(2) : prefill?.amount ?? '');
  const [date, setDate] = useState(editing?.date ?? prefill?.date ?? today());
  const [paidBy, setPaidBy] = useState(editing?.paidBy ?? snapshot.me.userId);
  const [selected, setSelected] = useState<string[]>(editing?.splitAmong ?? members.filter(m => m.status === 'Active').map(m => m.userId));
  const [splitType, setSplitType] = useState<SplitType>(editing?.splitType ?? 'EQUAL');
  const [vals, setVals] = useState<Record<string, string>>(() => {
    if (!editing) return {};
    const o: Record<string, string> = {};
    for (const [id, v] of Object.entries(editing.splitValues)) o[id] = editing.splitType === 'EXACT' ? (v / 100).toFixed(2) : editing.splitType === 'PERCENT' ? String(v / 100) : String(v);
    return o;
  });
  const [payee, setPayee] = useState(editing?.payee ?? prefill?.merchant ?? '');
  const [paymentRef, setPaymentRef] = useState(editing?.paymentRef ?? prefill?.ref ?? '');
  const [paymentApp, setPaymentApp] = useState(editing?.paymentAppName ?? '');
  const [fromMessage, setFromMessage] = useState(editing?.entrySource === 'SMS' || !!prefill?.ref);
  const [pasted, setPasted] = useState('');
  const [parseNote, setParseNote] = useState<{ kind: 'info' | 'warn'; text: string } | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalPaise = parseRupees(amountText);
  const splitValues: Record<string, number> = {};
  for (const id of selected) {
    const t = (vals[id] ?? '').trim();
    if (splitType === 'EXACT') splitValues[id] = parseRupees(t) ?? 0;
    else if (splitType === 'PERCENT') splitValues[id] = Math.round((Number(t) || 0) * 100);
    else if (splitType === 'SHARES') splitValues[id] = Number(t) || 0;
  }
  const sumVals = Object.values(splitValues).reduce((a, b) => a + b, 0);
  let splitProblem: string | null = null;
  if (selected.length === 0) splitProblem = 'Choose who shares this';
  else if (totalPaise !== null) {
    if (splitType === 'EXACT' && sumVals !== totalPaise) splitProblem = `Left to assign: ${totalPaise - sumVals < 0 ? '-' : ''}${formatRupees(totalPaise - sumVals)}`;
    if (splitType === 'PERCENT' && sumVals !== 10000) splitProblem = `Percentages add up to ${sumVals / 100}, need 100`;
    if (splitType === 'SHARES' && selected.some(id => !(splitValues[id] > 0))) splitProblem = 'Every person needs at least 1 share';
  }
  const preview = totalPaise !== null && !splitProblem ? shares(totalPaise, selected, splitType, splitType === 'EQUAL' ? {} : splitValues) : null;
  const valid = item.trim().length > 0 && totalPaise !== null && !splitProblem && /^\d{4}-\d{2}-\d{2}$/.test(date);

  // One id per user action: a retry of the same form is safe, an edited form is a new request.
  const reqId = useRef(newRequestId());
  useEffect(() => { reqId.current = newRequestId(); }, [item, amountText, date, paidBy, splitType, selected.join(), JSON.stringify(vals), payee, paymentRef, paymentApp]);
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  const toggle = (id: string) => setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  const readMessage = (text: string) => {
    const d = parseDebit(text);
    if (!d) { setParseNote({ kind: 'warn', text: "Couldn't find an amount in that text." }); return; }
    setAmountText((d.amountPaise / 100).toFixed(2));
    if (d.merchant) { setPayee(d.merchant); setItem(i => i || d.merchant!); }
    if (d.ref) setPaymentRef(d.ref);
    if (d.date) setDate(d.date);
    setFromMessage(true);
    setParseNote(d.looksLikeDebit ? { kind: 'info', text: 'Filled in from the message. Check the details.' } : { kind: 'warn', text: "This doesn't look like a payment you made. Check the details before saving." });
  };

  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); setPasted(t); readMessage(t); } catch { setParseNote({ kind: 'warn', text: 'Paste is blocked here. Long-press in the box and choose Paste.' }); }
  };

  const save = async () => {
    if (!valid || totalPaise === null) return;
    setBusy(true); setError(null);
    const fields = {
      groupId: snapshot.group.groupId, date, item: item.trim(), amount: totalPaise / 100, paidBy, splitAmong: selected,
      splitType, splitValues: splitType === 'EQUAL' ? {} : splitValues,
      paymentMode: (paymentRef.trim() ? 'ONLINE' : 'MANUAL') as 'ONLINE' | 'MANUAL',
      paymentApp: paymentApp.trim(), paymentAppName: paymentApp.trim(), paymentRef: paymentRef.trim(), payee: payee.trim(),
      entrySource: (fromMessage ? 'SMS' : 'MANUAL_ENTRY') as 'SMS' | 'MANUAL_ENTRY', verified: false,
      requestId: reqId.current,
    };
    try {
      if (editing) await call(client, 'updateExpense', { ...fields, transactionId: editing.id });
      else await call(client, 'addExpense', fields);
      onSaved();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>{editing ? 'Edit expense' : 'Add expense'}</h2>

      {!editing && (
        <details>
          <summary>Add from a bank message or screenshot</summary>
          <p className="muted small">Spliter can't read SMS or notifications on iPhone. Paste the message here, or pick a screenshot and copy its text.</p>
          <textarea rows={3} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Paste the debit message" />
          <div className="row">
            <button type="button" className="secondary" onClick={paste}>Paste from clipboard</button>
            <button type="button" className="secondary" disabled={!pasted.trim()} onClick={() => readMessage(pasted)}>Read message</button>
          </div>
          <label>Payment screenshot (stays on this device)
            <input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; setImageUrl(f ? URL.createObjectURL(f) : null); }} />
          </label>
          {imageUrl && (
            <>
              <img className="shot" src={imageUrl} alt="Selected payment screenshot" />
              <p className="muted small">On iPhone, touch and hold the text in the picture, choose Copy, then paste it in the box above.</p>
            </>
          )}
          {parseNote && <Notice kind={parseNote.kind}>{parseNote.text}</Notice>}
        </details>
      )}

      <label>What was it for?
        <input value={item} onChange={e => setItem(e.target.value)} maxLength={100} />
      </label>
      <label>Amount (₹)
        <input inputMode="decimal" value={amountText} onChange={e => setAmountText(e.target.value)} placeholder="0.00" />
      </label>
      {amountText && totalPaise === null && <p className="bad">Enter an amount like 450 or 450.50</p>}
      <label>Date
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
      </label>
      <label>Paid by
        <select value={paidBy} onChange={e => setPaidBy(e.target.value)}>
          {members.map(m => <option key={m.userId} value={m.userId}>{m.name}</option>)}
        </select>
      </label>

      <fieldset>
        <legend>Split</legend>
        <select value={splitType} onChange={e => setSplitType(e.target.value as SplitType)} aria-label="Split type">
          {TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <p className="muted small">{TYPES.find(t => t.id === splitType)?.hint}</p>
        {members.map(m => {
          const on = selected.includes(m.userId);
          return (
            <div className="split-row" key={m.userId}>
              <label className="check"><input type="checkbox" checked={on} onChange={() => toggle(m.userId)} /> {m.name}</label>
              {on && splitType !== 'EQUAL' && (
                <input className="num" inputMode="decimal" aria-label={`${m.name} ${splitType.toLowerCase()}`} value={vals[m.userId] ?? ''} onChange={e => setVals(v => ({ ...v, [m.userId]: e.target.value }))} />
              )}
              {on && preview && <span className="muted">{formatRupees(preview[m.userId] ?? 0)}</span>}
            </div>
          );
        })}
        {splitProblem && <p className="bad">{splitProblem}</p>}
      </fieldset>

      <details>
        <summary>Payment details (optional)</summary>
        <label>Payee<input value={payee} onChange={e => setPayee(e.target.value)} /></label>
        <label>Payment app<input value={paymentApp} onChange={e => setPaymentApp(e.target.value)} placeholder="GPay, PhonePe, …" /></label>
        <label>UPI transaction ID<input inputMode="numeric" value={paymentRef} onChange={e => setPaymentRef(e.target.value)} /></label>
      </details>

      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" disabled={!valid || busy} onClick={save}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add expense'}</button>
    </section>
  );
}
