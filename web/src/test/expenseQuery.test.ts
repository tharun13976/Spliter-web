import { describe, expect, it } from 'vitest';
import type { Txn } from '../api/spliter-api';
import { EMPTY_FILTERS, activeFilterKeys, clearFilter, perPersonShares, queryExpenses } from '../core/expenseQuery';
import { blockedReason } from '../features/groups/ExpenseDetail';

const mk = (id: string, date: string, amountPaise: number, extra: Partial<Txn> = {}): Txn => ({
  id, date, item: id, amount: amountPaise / 100, amountPaise, paidBy: 'a', splitAmong: ['a', 'b'], splitType: 'EQUAL',
  splitValues: {}, kind: 'EXPENSE', paymentMode: 'MANUAL', paymentApp: '', paymentAppName: '', paymentRef: '', payee: '',
  entrySource: 'MANUAL_ENTRY', verified: false, createdBy: 'a', edited: false, ...extra,
} as Txn);

const rows = [
  mk('t1', '2025-01-05', 10000),
  mk('t2', '2025-01-05', 50000, { paymentMode: 'ONLINE', paymentApp: 'GPAY' }),
  mk('t3', '2025-02-01', 20000, { paidBy: 'b', kind: 'PAYMENT' }),
];

describe('expenseQuery', () => {
  it('filters by date, amount, mode/app and payer', () => {
    expect(queryExpenses(rows, { ...EMPTY_FILTERS, dateFrom: '2025-01-10' }, 'DATE_DESC').map((t) => t.id)).toEqual(['t3']);
    expect(queryExpenses(rows, { ...EMPTY_FILTERS, minPaise: 15000, maxPaise: 30000 }, 'DATE_DESC').map((t) => t.id)).toEqual(['t3']);
    expect(queryExpenses(rows, { ...EMPTY_FILTERS, mode: 'GPAY' }, 'DATE_DESC').map((t) => t.id)).toEqual(['t2']);
    expect(queryExpenses(rows, { ...EMPTY_FILTERS, mode: 'MANUAL' }, 'DATE_DESC').map((t) => t.id)).toEqual(['t3', 't1']);
    expect(queryExpenses(rows, { ...EMPTY_FILTERS, payer: 'b' }, 'DATE_DESC').map((t) => t.id)).toEqual(['t3']);
  });

  it('sorts with a stable date-then-id tie-break', () => {
    expect(queryExpenses(rows, EMPTY_FILTERS, 'DATE_DESC').map((t) => t.id)).toEqual(['t3', 't2', 't1']);
    expect(queryExpenses(rows, EMPTY_FILTERS, 'DATE_ASC').map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(queryExpenses(rows, EMPTY_FILTERS, 'AMOUNT_DESC').map((t) => t.id)).toEqual(['t2', 't3', 't1']);
  });

  it('tracks and clears active filters together', () => {
    const f = { ...EMPTY_FILTERS, dateFrom: '2025-01-01', dateTo: '2025-02-01', minPaise: 1 };
    expect(activeFilterKeys(f)).toEqual(['dateFrom', 'minPaise']);
    expect(clearFilter(clearFilter(f, 'dateTo'), 'maxPaise')).toEqual(EMPTY_FILTERS);
  });

  it('computes per-person shares that add up and explains blocked edits', () => {
    const t = mk('x', '2025-01-01', 10001, { splitAmong: ['a', 'b', 'c'] });
    expect(perPersonShares(t).reduce((s, p) => s + p.paise, 0)).toBe(10001);
    const ctx = { role: 'Member', isAdmin: false, locked: true, myUserId: 'z', managersInvite: false } as never;
    expect(blockedReason(ctx, t)).toBeTruthy();
  });
});
