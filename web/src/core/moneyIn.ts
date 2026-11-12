/** Helpers for money in / out: who to suggest, which expense a refund belongs to, and the expense after a refund (port of MoneyIn.kt). */
import { shares } from '../api/money.ts';
import type { Member, Suggestion, Txn } from '../api/spliter-api.d.ts';
import type { Direction } from './messages.ts';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** True when the counterparty and the name share a word of 3+ letters. */
export function nameMatches(a: string | null, b: string): boolean {
  if (!a) return false;
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const words = new Set(y.split(' ').filter(w => w.length >= 3));
  return x.split(' ').some(w => w.length >= 3 && words.has(w));
}

/**
 * The member this payment most likely involves: a suggested settlement of exactly the same amount first,
 * otherwise a single unique name match. Null when unsure.
 */
export function suggestMember(dir: Direction, me: string, members: Member[], suggestions: Suggestion[], amountPaise: number, counterparty: string | null): string | null {
  const active = members.filter(m => m.status === 'Active' && m.userId !== me);
  const same = suggestions.filter(s => s.paise === amountPaise && (dir === 'IN' ? s.toId === me : s.fromId === me));
  if (same.length === 1) {
    const id = dir === 'IN' ? same[0].fromId : same[0].toId;
    if (active.some(m => m.userId === id)) return id;
  }
  const named = active.filter(m => nameMatches(counterparty, m.name));
  return named.length === 1 ? named[0].userId : null;
}

/** Expenses a refund could belong to: bigger than the refund, name matches first, then newest. */
export function refundCandidates(txns: Txn[], counterparty: string | null, refundPaise: number): Txn[] {
  const ok = txns.filter(t => t.kind === 'EXPENSE' && t.entryType !== 'Income' && t.amountPaise > refundPaise);
  const hit = (t: Txn) => nameMatches(counterparty, t.item) || nameMatches(counterparty, t.payee);
  return ok.sort((a, b) => Number(hit(b)) - Number(hit(a)) || b.date.localeCompare(a.date));
}

/**
 * The expense after a refund. Equal splits: lower total. Percent / shares: same values, lower total.
 * Exact: amounts rescaled with largest remainder so they add up. Null when the refund is not allowed
 * (not an expense, zero or negative, or the whole amount or more).
 */
export function afterRefund(t: Txn, refundPaise: number): { amountPaise: number; splitValues: Record<string, number> } | null {
  if (t.kind !== 'EXPENSE' || !Number.isInteger(refundPaise) || refundPaise <= 0 || refundPaise >= t.amountPaise) return null;
  const amountPaise = t.amountPaise - refundPaise;
  if (t.splitType === 'EXACT') {
    const ids = t.splitAmong;
    const weights: Record<string, number> = {};
    ids.forEach(id => { weights[id] = t.splitValues[id] ?? 0; });
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    const out = total > 0 ? shares(amountPaise, ids, 'SHARES', weights) : shares(amountPaise, ids, 'EQUAL', {});
    return { amountPaise, splitValues: out };
  }
  return { amountPaise, splitValues: t.splitType === 'EQUAL' ? {} : { ...t.splitValues } };
}
