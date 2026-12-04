/**
 * Money-in helpers (AGENT_BUILD_SPEC.md §10.6): refund math and payer suggestions for the Payments
 * review list. Refund recalculates split values proportionally by split type with largest-remainder
 * rules (reusing the weighted distribution already in `money.ts`), refuses when an exact share would
 * vanish, and never touches closed-cycle data (the caller only offers current-cycle expenses).
 */
import type { SplitType, Txn } from '../api/spliter-api';
import { shares } from './money';

export interface RefundableTxn {
  amountPaise: number;
  splitType: SplitType;
  splitAmong: string[];
  splitValues: Record<string, number>;
}

export interface RefundResult {
  amountPaise: number;
  splitType: SplitType;
  splitAmong: string[];
  splitValues: Record<string, number>;
}

/**
 * null means "refuse": refund must be strictly less than the expense, and an EXACT split must not be
 * rescaled down to a vanishing (< ₹0.01) share for anyone. EQUAL/PERCENT/SHARES keep their original
 * weights — only the total changes, so `shares()` recomputes each person's cut from the new total.
 */
export function afterRefund(txn: RefundableTxn, refundPaise: number): RefundResult | null {
  if (!Number.isFinite(refundPaise) || refundPaise <= 0 || refundPaise >= txn.amountPaise) return null;
  const newTotal = txn.amountPaise - refundPaise;
  if (txn.splitType !== 'EXACT') {
    return { amountPaise: newTotal, splitType: txn.splitType, splitAmong: txn.splitAmong, splitValues: txn.splitValues };
  }
  // Rescale the original exact paise amounts proportionally (largest remainder), using them as weights.
  const rescaled = shares(newTotal, txn.splitAmong, 'SHARES', txn.splitValues);
  if (txn.splitAmong.some((id) => (rescaled[id] ?? 0) < 1)) return null;
  return { amountPaise: newTotal, splitType: 'EXACT', splitAmong: txn.splitAmong, splitValues: rescaled };
}

/** Editable current-cycle expenses a refund can be applied to (payments never qualify). */
export function refundCandidates(txns: Txn[]): Txn[] {
  return txns.filter((t) => t.kind === 'EXPENSE' && t.amountPaise > 0);
}

/** A person is suggested only when the parsed name uniquely matches one active member. */
export function suggestPayerByName(members: { userId: string; name: string; status?: string }[], counterparty?: string): string | null {
  if (!counterparty) return null;
  const needle = counterparty.trim().toLowerCase();
  if (!needle) return null;
  const matches = members.filter((m) => {
    const name = m.name.trim().toLowerCase();
    return name === needle || name.includes(needle) || needle.includes(name);
  });
  return matches.length === 1 ? matches[0].userId : null;
}

/** Or suggested because a settlement of the exact same amount makes the sender obvious. */
export function suggestPayerByAmount(suggestions: { fromId: string; paise: number }[], amountPaise: number): string | null {
  const matches = suggestions.filter((s) => s.paise === amountPaise);
  return matches.length === 1 ? matches[0].fromId : null;
}
