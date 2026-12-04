/**
 * Group expense Add/Edit form (AGENT_BUILD_SPEC.md §9.2/§9.3). All split math is integer paise via
 * `core/splits.ts`/`core/money.ts`; a Sub member can never appear in the split picker. Used both from
 * `/add` (new expense) and inline from the Expenses tab (edit).
 */
import { useMemo, useState } from 'react';
import type { Member, SplitType, Txn } from '@/api/spliter-api';
import { formatRupees, parseRupees } from '@/core/money';
import { defaultSplitValues, splitPreview, splitProblem } from '@/core/splits';

const PAYMENT_APPS = ['GPAY', 'PHONEPE', 'PAYTM', 'BHIM', 'AMAZONPAY', 'CRED', 'WHATSAPP', 'BANK_APP', 'OTHER_UPI', 'CASH', 'CARD', 'OTHER'] as const;
const SPLIT_TYPES: SplitType[] = ['EQUAL', 'EXACT', 'PERCENT', 'SHARES'];

export interface ExpenseFormValues {
  date: string; item: string; amountPaise: number; paidBy: string; splitAmong: string[];
  splitType: SplitType; splitValues: Record<string, number>;
  paymentMode: 'ONLINE' | 'MANUAL'; paymentApp: string; paymentAppName: string; paymentRef: string; payee: string;
}

export function ExpenseForm({
  members, currentUserId, initial, busy, error, onSubmit, onCancel, submitLabel,
}: {
  members: Member[];
  currentUserId: string;
  initial?: Txn;
  busy: boolean;
  error: string | null;
  onSubmit: (values: ExpenseFormValues) => void;
  onCancel?: () => void;
  submitLabel: string;
}) {
  const eligible = useMemo(() => members.filter((m) => m.role !== 'Sub' && m.status !== 'Declined'), [members]);
  const eligibleIds = eligible.map((m) => m.userId);

  const [date, setDate] = useState(initial?.date ?? new Date().toISOString().slice(0, 10));
  const [item, setItem] = useState(initial?.item ?? '');
  const [amountText, setAmountText] = useState(initial ? String(initial.amountPaise / 100) : '');
  const [paidBy, setPaidBy] = useState(initial?.paidBy ?? currentUserId);
  const [splitAmong, setSplitAmong] = useState<string[]>(initial?.splitAmong ?? eligibleIds);
  const [splitType, setSplitType] = useState<SplitType>(initial?.splitType ?? 'EQUAL');
  const [splitValues, setSplitValues] = useState<Record<string, number>>(initial?.splitValues ?? {});
  const [paymentMode, setPaymentMode] = useState<'ONLINE' | 'MANUAL'>(initial?.paymentMode ?? 'MANUAL');
  const [paymentApp, setPaymentApp] = useState(initial?.paymentApp ?? '');
  const [paymentAppName, setPaymentAppName] = useState(initial?.paymentAppName ?? '');
  const [paymentRef, setPaymentRef] = useState(initial?.paymentRef ?? '');
  const [payee, setPayee] = useState(initial?.payee ?? '');

  const amountPaise = parseRupees(amountText) ?? 0;

  function changeSplitType(type: SplitType) {
    setSplitType(type);
    setSplitValues(defaultSplitValues(type, splitAmong, amountPaise));
  }
  function resetEvenly() {
    setSplitValues(defaultSplitValues(splitType, splitAmong, amountPaise));
  }
  function toggleMember(id: string) {
    const next = splitAmong.includes(id) ? splitAmong.filter((x) => x !== id) : [...splitAmong, id];
    setSplitAmong(next);
    setSplitValues(defaultSplitValues(splitType, next, amountPaise));
  }
  function selectAll() { setSplitAmong(eligibleIds); setSplitValues(defaultSplitValues(splitType, eligibleIds, amountPaise)); }
  function selectNone() { setSplitAmong([]); setSplitValues({}); }

  const preview = amountPaise > 0 ? splitPreview(amountPaise, splitAmong, splitType, splitValues) : {};
  const problem = amountPaise <= 0 ? 'Enter an amount greater than 0'
    : item.trim() === '' ? 'Enter what this was for'
    : splitProblem(amountPaise, splitAmong, splitType, splitValues);

  function submit() {
    if (problem) return;
    onSubmit({ date, item: item.trim(), amountPaise, paidBy, splitAmong, splitType, splitValues, paymentMode, paymentApp, paymentAppName, paymentRef, payee });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {initial && <p>Editing expense</p>}
      <label htmlFor="expense-date">Date</label>
      <input id="expense-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

      <label htmlFor="expense-item">What was it for?</label>
      <input id="expense-item" value={item} onChange={(e) => setItem(e.target.value)} />

      <label htmlFor="expense-amount">Amount</label>
      <input id="expense-amount" inputMode="decimal" value={amountText} onChange={(e) => { setAmountText(e.target.value); setSplitValues((v) => (splitType === 'EQUAL' ? v : defaultSplitValues(splitType, splitAmong, parseRupees(e.target.value) ?? 0))); }} />

      <label htmlFor="expense-paidby">Paid by</label>
      <select id="expense-paidby" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
        {eligible.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
      </select>

      <fieldset>
        <legend>Split between</legend>
        <button type="button" onClick={selectAll}>All</button>
        <button type="button" onClick={selectNone}>None</button>
        {eligible.map((m) => (
          <label key={m.userId}>
            <input type="checkbox" checked={splitAmong.includes(m.userId)} onChange={() => toggleMember(m.userId)} />
            {m.name}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Split type</legend>
        {SPLIT_TYPES.map((t) => (
          <label key={t}>
            <input type="radio" name="splitType" checked={splitType === t} onChange={() => changeSplitType(t)} />
            {t[0] + t.slice(1).toLowerCase()}
          </label>
        ))}
        {splitType !== 'EQUAL' && <button type="button" onClick={resetEvenly}>Reset evenly</button>}
      </fieldset>

      {splitAmong.length > 0 && (
        <ul>
          {splitAmong.map((id) => {
            const name = eligible.find((m) => m.userId === id)?.name ?? id;
            if (splitType === 'EQUAL') return <li key={id}>{name}: {formatRupees(preview[id] ?? 0)}</li>;
            return (
              <li key={id}>
                {name}:{' '}
                <input
                  aria-label={`${splitType === 'PERCENT' ? 'Percent' : splitType === 'SHARES' ? 'Shares' : 'Amount'} for ${name}`}
                  inputMode="decimal"
                  value={splitType === 'PERCENT' ? ((splitValues[id] ?? 0) / 100).toString() : (splitType === 'EXACT' ? ((splitValues[id] ?? 0) / 100).toString() : (splitValues[id] ?? 0).toString())}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    const stored = splitType === 'PERCENT' ? Math.round(raw * 100) : splitType === 'EXACT' ? Math.round(raw * 100) : Math.round(raw);
                    setSplitValues((v) => ({ ...v, [id]: Number.isFinite(stored) ? stored : 0 }));
                  }}
                  style={{ width: '5em' }}
                />
                {' '}= {formatRupees(preview[id] ?? 0)}
              </li>
            );
          })}
        </ul>
      )}

      <fieldset>
        <legend>Paid via</legend>
        <label><input type="radio" name="paymentMode" checked={paymentMode === 'MANUAL'} onChange={() => setPaymentMode('MANUAL')} /> Manual / cash</label>
        <label><input type="radio" name="paymentMode" checked={paymentMode === 'ONLINE'} onChange={() => setPaymentMode('ONLINE')} /> Online</label>
        {paymentMode === 'ONLINE' && (
          <>
            <label htmlFor="expense-app">App</label>
            <select id="expense-app" value={paymentApp} onChange={(e) => setPaymentApp(e.target.value)}>
              <option value="">Choose…</option>
              {PAYMENT_APPS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            {paymentApp === 'OTHER' && (
              <input aria-label="App name" placeholder="App name" value={paymentAppName} onChange={(e) => setPaymentAppName(e.target.value)} />
            )}
            <label htmlFor="expense-payee">Payee</label>
            <input id="expense-payee" value={payee} onChange={(e) => setPayee(e.target.value)} />
            <label htmlFor="expense-ref">Reference / UPI ID</label>
            <input id="expense-ref" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} />
          </>
        )}
      </fieldset>

      {error && <p role="alert">{error}</p>}
      {problem && <p>{problem}</p>}
      <button type="submit" disabled={busy || !!problem}>{busy ? 'Saving…' : submitLabel}</button>
      {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
    </form>
  );
}
