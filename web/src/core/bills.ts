import type { BillRepeat } from '../api/spliter-api.d.ts';

/** Pure date maths on yyyy-MM-dd strings (UTC, no time zones). Must match docs/test-vectors/bills.json. */

const pad = (n: number) => String(n).padStart(2, '0');
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-12

function parse(d: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) throw new Error(`Bad date: ${d}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function addDays(date: string, n: number): string {
  const [y, m, d] = parse(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parse(a), [by, bm, bd] = parse(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** The anchor is taken from the first due date and never changes: day of month (MONTHLY), MMDD (YEARLY). */
export function anchorFor(repeat: BillRepeat, due: string): number | '' {
  const [, m, d] = parse(due);
  if (repeat === 'MONTHLY') return d;
  if (repeat === 'YEARLY') return m * 100 + d;
  return '';
}

/** Next due date after `due`, or null for a one-off bill. */
export function nextDue(repeat: BillRepeat, interval: number, due: string, anchor: number | ''): string | null {
  const n = Math.max(1, Math.floor(interval) || 1);
  const [y, m, d] = parse(due);
  switch (repeat) {
    case 'NONE': return null;
    case 'DAILY': return addDays(due, n);
    case 'WEEKLY': return addDays(due, 7 * n);
    case 'MONTHLY': {
      const day = typeof anchor === 'number' && anchor > 0 ? anchor : d;
      const idx = y * 12 + (m - 1) + n;
      const ny = Math.floor(idx / 12), nm = (idx % 12) + 1;
      return fmt(ny, nm, Math.min(day, daysIn(ny, nm)));
    }
    case 'YEARLY': {
      const a = typeof anchor === 'number' && anchor > 0 ? anchor : m * 100 + d;
      const am = Math.floor(a / 100), ad = a % 100, ny = y + n;
      return fmt(ny, am, Math.min(ad, daysIn(ny, am)));
    }
  }
}

export type BillStatus = 'overdue' | 'today' | 'soon' | 'later';

/** Bills due within this many days count as "due soon". */
export const SOON_DAYS = 7;

export function billStatus(due: string, today: string): BillStatus {
  const n = daysBetween(today, due);
  if (n < 0) return 'overdue';
  if (n === 0) return 'today';
  return n <= SOON_DAYS ? 'soon' : 'later';
}

interface BillLike { active: boolean; dueDate: string }

/** Active bills split into due soon (overdue, today, next 7 days), later, and paused. Each sorted by date. */
export function groupBills<T extends BillLike>(bills: T[], today: string) {
  const byDate = (a: T, b: T) => a.dueDate.localeCompare(b.dueDate);
  const active = bills.filter(b => b.active);
  return {
    soon: active.filter(b => billStatus(b.dueDate, today) !== 'later').sort(byDate),
    later: active.filter(b => billStatus(b.dueDate, today) === 'later').sort(byDate),
    paused: bills.filter(b => !b.active).sort(byDate),
  };
}

/** Number of active bills due today or overdue (for a badge). */
export const billsDueCount = (bills: BillLike[], today: string) =>
  bills.filter(b => b.active && b.dueDate <= today).length;

export function repeatLabel(repeat: BillRepeat, interval: number): string {
  if (repeat === 'NONE') return 'One time';
  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[repeat];
  return interval <= 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`;
}
