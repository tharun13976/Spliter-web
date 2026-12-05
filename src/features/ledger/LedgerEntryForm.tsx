/**
 * Personal Ledger entry form (AGENT_BUILD_SPEC.md §11.2 Entries): Income/Expense toggle, category
 * chips from the exact shared list/order, no split-member UI — every save sends `paidBy:'self'` and
 * `splitAmong:['self']`. Shared by the Add flow (`AddPage`) and the Ledger Entries tab (add + edit).
 */
import { useState } from 'react';
import type { Txn } from '@/api/spliter-api';
import { parseRupees } from '@/core/money';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, OTHER_INCOME_CATEGORY } from '@/core/categories';

export type LedgerEntryType = 'Expense' | 'Income';
export interface LedgerEntryValues {
  date: string;
  item: string;
  amountPaise: number;
  entryType: LedgerEntryType;
  category: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function LedgerEntryForm({
  initial, busy, error, submitLabel, onSubmit, onCancel,
}: {
  initial?: Txn & { entryType?: LedgerEntryType; category?: string };
  busy: boolean;
  error: string | null;
  submitLabel: string;
  onSubmit: (values: LedgerEntryValues) => void;
  onCancel?: () => void;
}) {
  const [entryType, setEntryType] = useState<LedgerEntryType>(initial?.entryType ?? 'Expense');
  const [date, setDate] = useState(initial?.date ?? todayIso());
  const [item, setItem] = useState(initial?.item ?? '');
  const [amountText, setAmountText] = useState(initial ? String(initial.amountPaise / 100) : '');
  const [category, setCategory] = useState(initial?.category ?? (initial?.entryType === 'Income' ? OTHER_INCOME_CATEGORY : ''));
  const [touched, setTouched] = useState(false);

  const chips = entryType === 'Income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const amountPaise = parseRupees(amountText);
  const problem = !item.trim() ? 'Enter what this was for' : amountPaise === null ? 'Enter an amount greater than 0' : !category ? 'Choose a category' : null;

  function switchType(next: LedgerEntryType) {
    setEntryType(next);
    // The previous category may not belong to the new list; reset so Save stays honest.
    if (next === 'Income' && !INCOME_CATEGORIES.includes(category)) setCategory(OTHER_INCOME_CATEGORY);
    if (next === 'Expense' && !EXPENSE_CATEGORIES.includes(category)) setCategory('');
  }

  function submit() {
    setTouched(true);
    if (problem || amountPaise === null) return;
    onSubmit({ date, item: item.trim(), amountPaise, entryType, category });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {initial && <p><strong>Editing entry</strong></p>}
      <fieldset>
        <legend>Type</legend>
        <label><input type="radio" name="ledger-entry-type" checked={entryType === 'Expense'} onChange={() => switchType('Expense')} /> Expense</label>
        <label><input type="radio" name="ledger-entry-type" checked={entryType === 'Income'} onChange={() => switchType('Income')} /> Income</label>
      </fieldset>

      <label htmlFor="le-date">Date</label>
      <input id="le-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

      <label htmlFor="le-item">What was it for?</label>
      <input id="le-item" value={item} onChange={(e) => setItem(e.target.value)} />

      <label htmlFor="le-amount">Amount</label>
      <input id="le-amount" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />

      <fieldset>
        <legend>Category</legend>
        {chips.map((c) => (
          <label key={c}>
            <input type="radio" name="ledger-category" checked={category === c} onChange={() => setCategory(c)} /> {c}
          </label>
        ))}
      </fieldset>

      {touched && problem && <p role="alert">{problem}</p>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      {onCancel && <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>}
    </form>
  );
}
