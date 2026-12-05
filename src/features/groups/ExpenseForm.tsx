/**
 * Group expense Add/Edit form (AGENT_BUILD_SPEC.md §9.2/§9.3). All split math is integer paise via
 * `core/splits.ts`/`core/money.ts`; a Sub member can never appear in the split picker. Used both from
 * `/add` (new expense) and inline from the Expenses tab (edit).
 */
import { useMemo, useState } from 'react';
import type { Member, SplitType, Txn } from '@/api/spliter-api';
import { formatRupees, parseRupees } from '@/core/money';
import { defaultSplitValues, splitPreview, splitProblem } from '@/core/splits';

export const PAYMENT_APPS = ['GPAY', 'PHONEPE', 'PAYTM', 'BHIM', 'AMAZONPAY', 'CRED', 'WHATSAPP', 'BANK_APP', 'OTHER_UPI', 'CASH', 'CARD', 'OTHER'] as const;
const SPLIT_TYPES: SplitType[] = ['EQUAL', 'EXACT', 'PERCENT', 'SHARES'];

function splitInputValue(type: SplitType, value: number | undefined): string {
  if (type === 'SHARES') return String(value ?? 0);
  return String((value ?? 0) / 100);
}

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
  const [splitInputText, setSplitInputText] = useState<Record<string, string>>(() =>
    Object.fromEntries((initial?.splitAmong ?? eligibleIds).map((id) => [id, splitInputValue(initial?.splitType ?? 'EQUAL', initial?.splitValues?.[id])])),
  );
  const [paymentMode, setPaymentMode] = useState<'ONLINE' | 'MANUAL'>(initial?.paymentMode ?? 'MANUAL');
  const [paymentApp, setPaymentApp] = useState(initial?.paymentApp ?? '');
  const [paymentAppName, setPaymentAppName] = useState(initial?.paymentAppName ?? '');
  const [paymentRef, setPaymentRef] = useState(initial?.paymentRef ?? '');
  const [payee, setPayee] = useState(initial?.payee ?? '');

  const amountPaise = parseRupees(amountText) ?? 0;

  function setDefaultSplit(type: SplitType, ids: string[], totalPaise: number) {
    const values = defaultSplitValues(type, ids, totalPaise);
    setSplitValues(values);
    setSplitInputText(Object.fromEntries(ids.map((id) => [id, splitInputValue(type, values[id])])));
  }
  function changeSplitType(type: SplitType) {
    setSplitType(type);
    setDefaultSplit(type, splitAmong, amountPaise);
  }
  function resetEvenly() {
    setDefaultSplit(splitType, splitAmong, amountPaise);
  }
  function toggleMember(id: string) {
    const next = splitAmong.includes(id) ? splitAmong.filter((x) => x !== id) : [...splitAmong, id];
    setSplitAmong(next);
    setDefaultSplit(splitType, next, amountPaise);
  }
  function selectAll() { setSplitAmong(eligibleIds); setDefaultSplit(splitType, eligibleIds, amountPaise); }
  function selectNone() { setSplitAmong([]); setSplitValues({}); setSplitInputText({}); }

  function changeAmount(text: string) {
    setAmountText(text);
    if (splitType !== 'EQUAL') setDefaultSplit(splitType, splitAmong, parseRupees(text) ?? 0);
  }

  const preview = amountPaise > 0 ? splitPreview(amountPaise, splitAmong, splitType, splitValues) : {};
  const problem = amountPaise <= 0 ? 'Enter an amount greater than 0'
    : item.trim() === '' ? 'Enter what this was for'
    : splitProblem(amountPaise, splitAmong, splitType, splitValues);

  function submit() {
    if (problem) return;
    onSubmit({ date, item: item.trim(), amountPaise, paidBy, splitAmong, splitType, splitValues, paymentMode, paymentApp, paymentAppName, paymentRef, payee });
  }

  return (
    <form className="expense-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {initial && <p className="form-note">Editing expense</p>}
      <section className="form-card">
        <label htmlFor="expense-item">What was it for?</label>
        <input id="expense-item" placeholder="Item (e.g. Dinner, Cab)" value={item} onChange={(e) => setItem(e.target.value)} />

        <label htmlFor="expense-amount">Amount</label>
        <input id="expense-amount" placeholder="Amount" inputMode="decimal" value={amountText} onChange={(e) => changeAmount(e.target.value)} />

        <label htmlFor="expense-date">Date</label>
        <input id="expense-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </section>

      <section className="form-card">
        <h2 className="form-card__title">Who paid?</h2>
        <label htmlFor="expense-paidby">Paid by</label>
        <select id="expense-paidby" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {eligible.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
        </select>
      </section>

      <fieldset className="form-card">
        <legend>Paid via (optional)</legend>
        <div className="chip-group">
          <label className="chip"><input type="radio" name="paymentMode" checked={paymentMode === 'MANUAL'} onChange={() => setPaymentMode('MANUAL')} /> Manual / cash</label>
          <label className="chip"><input type="radio" name="paymentMode" checked={paymentMode === 'ONLINE'} onChange={() => setPaymentMode('ONLINE')} /> Online</label>
        </div>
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
        <p className="form-hint">{paymentMode === 'ONLINE' ? 'Saved as an ONLINE entry' : 'Saved as a MANUAL entry'}</p>
      </fieldset>

      <fieldset className="form-card">
        <legend>Split between</legend>
        <div className="form-card__actions">
          <button type="button" className="link-button" onClick={selectAll}>All</button>
          <button type="button" className="link-button" onClick={selectNone}>None</button>
        </div>
        <fieldset className="chip-group chip-group--bare">
          <legend className="sr-only">Split type</legend>
          {SPLIT_TYPES.map((t) => (
            <label key={t} className="chip">
              <input type="radio" name="splitType" checked={splitType === t} onChange={() => changeSplitType(t)} />
              {t[0] + t.slice(1).toLowerCase()}
            </label>
          ))}
        </fieldset>
        {splitType !== 'EQUAL' && <button type="button" className="link-button" onClick={resetEvenly}>Reset evenly</button>}
        <p className="form-hint">{splitType === 'EQUAL' ? 'Everyone ticked pays the same.' : splitType === 'EXACT' ? 'Enter the exact amount each person pays.' : splitType === 'PERCENT' ? 'Enter each person\u2019s percentage.' : 'Enter shares per person.'}</p>
        <ul className="split-list">
          {eligible.map((m) => {
            const on = splitAmong.includes(m.userId);
            return (
              <li key={m.userId} className="split-row">
                <label className="split-row__who">
                  <input type="checkbox" checked={on} onChange={() => toggleMember(m.userId)} />
                  <span className="avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
                  <span>{m.name}</span>
                </label>
                {on && splitType === 'EQUAL' && <span className="split-row__amt">{formatRupees(preview[m.userId] ?? 0)}</span>}
                {on && splitType !== 'EQUAL' && (
                  <span className="split-row__amt">
                    <input
                      aria-label={`${splitType === 'PERCENT' ? 'Percent' : splitType === 'SHARES' ? 'Shares' : 'Amount'} for ${m.name}`}
                      inputMode="decimal"
                      value={splitInputText[m.userId] ?? splitInputValue(splitType, splitValues[m.userId])}
                      onChange={(e) => {
                        const text = e.target.value;
                        setSplitInputText((current) => ({ ...current, [m.userId]: text }));
                        const raw = Number(text);
                        const stored = splitType === 'SHARES' ? Math.round(raw) : Math.round(raw * 100);
                        setSplitValues((v) => ({ ...v, [m.userId]: Number.isFinite(stored) ? stored : 0 }));
                      }}
                    />
                    = {formatRupees(preview[m.userId] ?? 0)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      {error && <p role="alert">{error}</p>}
      {problem && <p className="form-hint">{problem}</p>}
      <button type="submit" className="button--primary form-submit" disabled={busy || !!problem}>{busy ? 'Saving…' : submitLabel}</button>
      {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
    </form>
  );
}
