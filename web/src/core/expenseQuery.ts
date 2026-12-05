/**
 * Expenses-tab filtering and sorting (mirrors Android `ExpenseQuery.kt`): payer, kind, date range,
 * amount range and payment mode/app, with a stable tie-break by date then id. Framework-free.
 */
import type { Txn } from '../api/spliter-api';
import { shares } from './money';

export type TypeFilter = 'ALL' | 'EXPENSE' | 'PAYMENT';
export type SortKey = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

export interface ExpenseFilters {
  payer: string;            // 'ALL' or a userId
  type: TypeFilter;
  dateFrom: string;         // yyyy-MM-dd or ''
  dateTo: string;           // yyyy-MM-dd or ''
  minPaise: number | null;
  maxPaise: number | null;
  mode: string;             // 'ALL', 'ONLINE', 'MANUAL' or a payment app code
}

export const EMPTY_FILTERS: ExpenseFilters = {
  payer: 'ALL', type: 'ALL', dateFrom: '', dateTo: '', minPaise: null, maxPaise: null, mode: 'ALL',
};

export function matchesFilters(t: Txn, f: ExpenseFilters): boolean {
  if (f.payer !== 'ALL' && t.paidBy !== f.payer) return false;
  if (f.type !== 'ALL' && t.kind !== f.type) return false;
  if (f.dateFrom && t.date < f.dateFrom) return false;
  if (f.dateTo && t.date > f.dateTo) return false;
  if (f.minPaise !== null && t.amountPaise < f.minPaise) return false;
  if (f.maxPaise !== null && t.amountPaise > f.maxPaise) return false;
  if (f.mode === 'ONLINE' && t.paymentMode !== 'ONLINE') return false;
  if (f.mode === 'MANUAL' && t.paymentMode === 'ONLINE') return false;
  if (f.mode !== 'ALL' && f.mode !== 'ONLINE' && f.mode !== 'MANUAL' && t.paymentApp !== f.mode) return false;
  return true;
}

export function sortExpenses(rows: Txn[], sort: SortKey): Txn[] {
  const byDate = (a: Txn, b: Txn) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  const cmp: Record<SortKey, (a: Txn, b: Txn) => number> = {
    DATE_DESC: (a, b) => byDate(b, a),
    DATE_ASC: byDate,
    AMOUNT_DESC: (a, b) => b.amountPaise - a.amountPaise || byDate(b, a),
    AMOUNT_ASC: (a, b) => a.amountPaise - b.amountPaise || byDate(b, a),
  };
  return [...rows].sort(cmp[sort]);
}

export function queryExpenses(txns: Txn[], f: ExpenseFilters, sort: SortKey): Txn[] {
  return sortExpenses(txns.filter((t) => matchesFilters(t, f)), sort);
}

/** Filters that differ from the default, in the order they are shown as removable chips. */
export function activeFilterKeys(f: ExpenseFilters): (keyof ExpenseFilters)[] {
  const keys: (keyof ExpenseFilters)[] = [];
  if (f.payer !== 'ALL') keys.push('payer');
  if (f.type !== 'ALL') keys.push('type');
  if (f.dateFrom || f.dateTo) keys.push('dateFrom');
  if (f.minPaise !== null || f.maxPaise !== null) keys.push('minPaise');
  if (f.mode !== 'ALL') keys.push('mode');
  return keys;
}

/** Clears the filter behind a chip (dates and amounts are cleared together). */
export function clearFilter(f: ExpenseFilters, key: keyof ExpenseFilters): ExpenseFilters {
  if (key === 'dateFrom' || key === 'dateTo') return { ...f, dateFrom: '', dateTo: '' };
  if (key === 'minPaise' || key === 'maxPaise') return { ...f, minPaise: null, maxPaise: null };
  return { ...f, [key]: EMPTY_FILTERS[key] };
}

/** Each participant's share of one entry, in paise (a payment's receiver owes the whole amount). */
export function perPersonShares(t: Txn): { userId: string; paise: number }[] {
  const s = shares(t.amountPaise, t.splitAmong, t.splitType, t.splitValues);
  return t.splitAmong.map((userId) => ({ userId, paise: s[userId] ?? 0 }));
}

export function splitDescription(t: Txn): string {
  if (t.kind === 'PAYMENT') return 'Settlement';
  const n = t.splitAmong.length;
  const people = `${n} ${n === 1 ? 'person' : 'people'}`;
  switch (t.splitType) {
    case 'EXACT': return `Exact amounts · ${people}`;
    case 'PERCENT': return `By percentage · ${people}`;
    case 'SHARES': return `By shares · ${people}`;
    default: return `Equal · ${people}`;
  }
}
