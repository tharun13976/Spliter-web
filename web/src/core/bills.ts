/**
 * Bill recurrence/due-date logic (AGENT_BUILD_SPEC.md §11.3). Verified by hand against every case in
 * `docs/test-vectors/bills.json`. The anchor is fixed from the first due date and never changes:
 * MONTHLY uses the original day-of-month (clamped only for that occurrence, e.g. 31 Jan -> 28 Feb ->
 * back to 31 Mar); YEARLY uses `MMDD` (e.g. 229 for 29 Feb) with the same clamp-then-restore behavior.
 * WEEKLY/DAILY ignore the anchor and simply add `interval` weeks/days. NONE never has a next due date.
 *
 * The backend is the source of truth for a bill's live `dueDate`/`anchor` (advanced by
 * `markBillPaid`/`skipBill`); this module is for client-side prediction (new-bill defaults, calendar
 * export) only — never used to silently override what the server returns.
 */
import type { BillRepeat } from '@/api/spliter-api';

const pad2 = (n: number) => String(n).padStart(2, '0');

export function parseIsoDate(iso: string): { year: number; month0: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month0: m - 1, day: d };
}

export function formatIsoDate(year: number, month0: number, day: number): string {
  return `${year}-${pad2(month0 + 1)}-${pad2(day)}`;
}

export const daysInMonth = (year: number, month0: number): number => new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

/** First due date's day-of-month (MONTHLY) or `MMDD` (YEARLY): what a new bill's `anchor` should be. */
export function anchorFor(repeat: BillRepeat, dueIso: string): number {
  const { month0, day } = parseIsoDate(dueIso);
  if (repeat === 'YEARLY') return (month0 + 1) * 100 + day;
  return day;
}

/**
 * Next due date after `dueIso`, or `null` for `NONE`. `anchor` is ignored for WEEKLY/DAILY.
 * Mirrors `docs/test-vectors/bills.json` exactly.
 */
export function nextDue(repeat: BillRepeat, interval: number, dueIso: string, anchor: number): string | null {
  const n = Math.max(1, interval || 1);
  const { year, month0, day } = parseIsoDate(dueIso);

  if (repeat === 'NONE') return null;

  if (repeat === 'DAILY') {
    const d = new Date(Date.UTC(year, month0, day + n));
    return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  if (repeat === 'WEEKLY') {
    const d = new Date(Date.UTC(year, month0, day + 7 * n));
    return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  if (repeat === 'MONTHLY') {
    const total = month0 + n;
    const ny = year + Math.floor(total / 12);
    const nm = ((total % 12) + 12) % 12;
    const nd = Math.min(anchor, daysInMonth(ny, nm));
    return formatIsoDate(ny, nm, nd);
  }

  // YEARLY: anchor is MMDD.
  const am = Math.floor(anchor / 100) - 1;
  const ad = anchor % 100;
  const ny = year + n;
  const nd = Math.min(ad, daysInMonth(ny, am));
  return formatIsoDate(ny, am, nd);
}

/** Quick-add chips (AGENT_BUILD_SPEC.md §11.3), each mapped to a valid shared category. */
export const BILL_QUICK_ADD: readonly { label: string; category: string }[] = [
  { label: 'Electricity', category: 'Electricity' },
  { label: 'Milk', category: 'Milk & newspaper' },
  { label: 'Newspaper', category: 'Milk & newspaper' },
  { label: 'Wi-Fi', category: 'Internet & phone' },
  { label: 'Rent', category: 'Rent' },
  { label: 'Water', category: 'Water' },
  { label: 'Mobile', category: 'Internet & phone' },
  { label: 'Gas', category: 'Other' },
  { label: 'OTT', category: 'Entertainment' },
];

export type BillView = 'DUE_SOON' | 'LATER' | 'PAUSED' | 'HISTORY';

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Due soon = active and due within 7 days (including overdue); Later = active and further out. */
export function billView(bill: { active: boolean; dueDate: string; repeat: BillRepeat }): 'DUE_SOON' | 'LATER' | 'PAUSED' {
  if (!bill.active) return 'PAUSED';
  const today = todayIso();
  const in7 = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  return bill.dueDate <= in7 || bill.dueDate <= today ? 'DUE_SOON' : 'LATER';
}
