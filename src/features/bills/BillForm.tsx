/**
 * Bill add/edit form (AGENT_BUILD_SPEC.md §11.3).
 */
import { useState } from 'react';
import type { Bill, BillRepeat } from '@/api/spliter-api';
import { parseRupees, formatRupees } from '@/core/money';
import { CATEGORIES } from '@/core/categories';
import { BILL_QUICK_ADD } from '@/core/bills';

const REPEATS: BillRepeat[] = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const REMIND_OFFSETS = [0, 1, 3, 7];

export interface BillFormValues {
  name: string;
  category: string;
  amountVaries: boolean;
  amountPaise?: number;
  dueDate: string;
  repeat: BillRepeat;
  interval: number;
  remindTime: string;
  remindBeforeDays: number[];
  defaultSpace: string;
  notes: string;
  active: boolean;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function BillForm({
  initial, spaces, busy, error, submitLabel, onSubmit, onCancel,
}: {
  initial?: Bill;
  spaces: { groupId: string; label: string }[];
  busy: boolean;
  error: string | null;
  submitLabel: string;
  onSubmit: (v: BillFormValues) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? CATEGORIES[0]);
  const [amountVaries, setAmountVaries] = useState(initial?.amountVaries ?? false);
  const [amountText, setAmountText] = useState(initial && !initial.amountVaries ? String(initial.amountPaise / 100) : '');
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? todayIso());
  const [repeat, setRepeat] = useState<BillRepeat>(initial?.repeat ?? 'MONTHLY');
  const [interval, setIntervalValue] = useState(initial?.interval ?? 1);
  const [remindTime, setRemindTime] = useState(initial?.remindTime ?? '09:00');
  const [remindBeforeDays, setRemindBeforeDays] = useState<number[]>(initial?.remindBeforeDays ?? [1]);
  const [defaultSpace, setDefaultSpace] = useState(initial?.defaultSpace ?? spaces[0]?.groupId ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [active, setActive] = useState(initial?.active ?? true);
  const [touched, setTouched] = useState(false);

  const amountPaise = amountVaries ? undefined : (parseRupees(amountText) ?? undefined);
  const problem = !name.trim() ? 'Enter a name'
    : !amountVaries && !amountPaise ? 'Enter an amount, or mark it as varying'
    : !dueDate ? 'Choose the first due date'
    : !defaultSpace ? 'Choose where this bill is paid from'
    : null;

  function toggleRemind(day: number) {
    setRemindBeforeDays((d) => (d.includes(day) ? d.filter((x) => x !== day) : [...d, day].sort((a, b) => a - b)));
  }

  function quickAdd(label: string, cat: string) {
    setName(label);
    setCategory(cat);
  }

  function submit() {
    setTouched(true);
    if (problem) return;
    onSubmit({ name: name.trim(), category, amountVaries, amountPaise, dueDate, repeat, interval, remindTime, remindBeforeDays, defaultSpace, notes: notes.trim(), active });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {!initial && (
        <fieldset>
          <legend>Quick add</legend>
          {BILL_QUICK_ADD.map((c) => (
            <button key={c.label} type="button" onClick={() => quickAdd(c.label, c.category)}>{c.label}</button>
          ))}
        </fieldset>
      )}

      <label htmlFor="bill-name">Name</label>
      <input id="bill-name" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="bill-category">Category</label>
      <select id="bill-category" value={category} onChange={(e) => setCategory(e.target.value)}>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>

      <label><input type="checkbox" checked={amountVaries} onChange={(e) => setAmountVaries(e.target.checked)} /> Amount varies each time</label>
      {!amountVaries && (
        <>
          <label htmlFor="bill-amount">Amount</label>
          <input id="bill-amount" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
        </>
      )}

      <label htmlFor="bill-due">First due date</label>
      <input id="bill-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />

      <label htmlFor="bill-repeat">Repeat</label>
      <select id="bill-repeat" value={repeat} onChange={(e) => setRepeat(e.target.value as BillRepeat)}>
        {REPEATS.map((r) => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}
      </select>

      {repeat !== 'NONE' && (
        <>
          <label htmlFor="bill-interval">Every</label>
          <input id="bill-interval" type="number" min={1} value={interval} onChange={(e) => setIntervalValue(Math.max(1, Number(e.target.value) || 1))} />
        </>
      )}

      <label htmlFor="bill-remind-time">Reminder time</label>
      <input id="bill-remind-time" type="time" value={remindTime} onChange={(e) => setRemindTime(e.target.value)} />

      <fieldset>
        <legend>Remind me</legend>
        {REMIND_OFFSETS.map((d) => (
          <label key={d}>
            <input type="checkbox" checked={remindBeforeDays.includes(d)} onChange={() => toggleRemind(d)} />
            {d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`}
          </label>
        ))}
      </fieldset>

      <label htmlFor="bill-space">Pay from</label>
      <select id="bill-space" value={defaultSpace} onChange={(e) => setDefaultSpace(e.target.value)}>
        <option value="">Choose…</option>
        {spaces.map((s) => <option key={s.groupId} value={s.groupId}>{s.label}</option>)}
      </select>

      <label htmlFor="bill-notes">Notes</label>
      <textarea id="bill-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />

      {initial && <label><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (uncheck to pause)</label>}

      {amountPaise !== undefined && amountPaise > 0 && <p>{formatRupees(amountPaise)}</p>}
      {touched && problem && <p role="alert">{problem}</p>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      {onCancel && <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>}
    </form>
  );
}
