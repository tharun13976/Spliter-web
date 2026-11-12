import { describe, expect, it } from 'vitest';
import { vector } from './vectors';
import { parseAny } from './messages';
import { afterRefund, nameMatches, refundCandidates, suggestMember } from './moneyIn';
import type { Txn } from '../api/spliter-api.d.ts';

interface Case { name: string; body: string; direction: 'OUT' | 'IN' | null; amountPaise?: number; counterparty?: string; ref?: string }

describe('messages.json vectors', () => {
  const v = vector<{ cases: Case[] }>('messages.json');
  it.each(v.cases.map(c => [c.name, c] as const))('%s', (_n, c) => {
    const r = parseAny(c.body);
    if (c.direction === null) { expect(r).toBeNull(); return; }
    expect(r?.direction).toBe(c.direction);
    expect(r?.amountPaise).toBe(c.amountPaise);
    if (c.counterparty !== undefined) expect(r?.counterparty).toBe(c.counterparty);
    if (c.ref !== undefined) { expect(r?.ref).toBe(c.ref); expect(r?.key).toBe(`R:${c.ref}`); }
  });
});

describe('parseAny dates and extras', () => {
  it('accepts a date within 3 days and ignores an old one', () => {
    const body = 'Rs 500.00 debited from a/c XX1234 on 24-10-26 to Bala';
    expect(parseAny(body, { nowMs: Date.UTC(2026, 9, 25) })?.date).toBe('2026-10-24');
    expect(parseAny(body, { nowMs: Date.UTC(2026, 11, 25) })?.date).toBeNull();
  });
  it('uses the extra debit words', () => {
    expect(parseAny('Rs 99 gone to Zomato')).toBeNull();
    expect(parseAny('Rs 99 gone to Zomato', { extraDebitWords: ['gone'] })?.direction).toBe('OUT');
  });
});

const txn = (o: Partial<Txn>): Txn => ({
  id: 't', date: '2026-10-01', item: 'Dinner', amount: 0, amountPaise: 90000, paidBy: 'a', splitAmong: ['a', 'b', 'c'],
  splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE', paymentMode: 'MANUAL', paymentApp: '', paymentAppName: '', paymentRef: '', payee: '',
  entrySource: 'MANUAL_ENTRY', verified: false, createdBy: 'a', edited: false, ...o,
});

describe('afterRefund', () => {
  it('equal: lowers the total', () => {
    expect(afterRefund(txn({}), 30000)).toEqual({ amountPaise: 60000, splitValues: {} });
  });
  it('percent and shares keep their values', () => {
    const pv = { a: 5000, b: 3000, c: 2000 };
    expect(afterRefund(txn({ splitType: 'PERCENT', splitValues: pv }), 10000)).toEqual({ amountPaise: 80000, splitValues: pv });
    const sv = { a: 2, b: 1, c: 1 };
    expect(afterRefund(txn({ splitType: 'SHARES', splitValues: sv }), 10000)?.splitValues).toEqual(sv);
  });
  it('exact: rescales and adds up', () => {
    const r = afterRefund(txn({ amountPaise: 1000, splitType: 'EXACT', splitValues: { a: 500, b: 300, c: 200 } }), 333)!;
    expect(r.amountPaise).toBe(667);
    expect(Object.values(r.splitValues).reduce((x, y) => x + y, 0)).toBe(667);
  });
  it('refuses zero, whole, bigger and non-expenses', () => {
    expect(afterRefund(txn({}), 0)).toBeNull();
    expect(afterRefund(txn({}), 90000)).toBeNull();
    expect(afterRefund(txn({}), 100000)).toBeNull();
    expect(afterRefund(txn({ kind: 'PAYMENT' }), 100)).toBeNull();
    expect(afterRefund(txn({}), 1.5)).toBeNull();
  });
});

describe('suggestions', () => {
  const members = [
    { userId: 'me', name: 'Me', status: 'Active', role: 'Admin', placeholder: false },
    { userId: 'b', name: 'Bala Raman', status: 'Active', role: 'Member', placeholder: false },
    { userId: 'c', name: 'Charu', status: 'Active', role: 'Member', placeholder: false },
  ] as never[];
  it('matches names', () => {
    expect(nameMatches('bala@okaxis', 'Bala Raman')).toBe(true);
    expect(nameMatches('RAVI KUMAR', 'Charu')).toBe(false);
  });
  it('prefers a settlement of the same amount, then a unique name', () => {
    const sug = [{ fromId: 'c', from: 'Charu', toId: 'me', to: 'Me', paise: 5000 }];
    expect(suggestMember('IN', 'me', members, sug, 5000, 'Bala')).toBe('c');
    expect(suggestMember('IN', 'me', members, [], 5000, 'Bala R')).toBe('b');
    expect(suggestMember('IN', 'me', members, [], 5000, 'Stranger')).toBeNull();
  });
  it('sorts refund candidates by name match then newest', () => {
    const list = [txn({ id: '1', date: '2026-10-05', item: 'Taxi' }), txn({ id: '2', date: '2026-10-01', item: 'Amazon order' }), txn({ id: '3', amountPaise: 100 })];
    expect(refundCandidates(list, 'AMAZON', 899).map(t => t.id)).toEqual(['2', '1']);
  });
});
