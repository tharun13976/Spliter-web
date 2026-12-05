/**
 * Sub-member fixed-amount preview (AGENT_BUILD_SPEC.md §12.3). Verified against
 * docs/test-vectors/subshares.json's calc_(users, txns, fixed): Sub-members pay
 * min(fixed, remaining total) in listUsers order; the rest (the "pool") is split among everyone
 * else by largest remainder, weighted by their normal (non-sub) shares. The server is the source of
 * truth for saved amounts (`setSubAmount`, and `fixedPaise`/`balances` in `snapshot`); this is only
 * for the admin's live preview while typing a new amount before saving.
 */
import { shares, type SplitType } from './money';

export interface SubTxnLike { amountPaise: number; splitAmong: string[]; splitType: SplitType; splitValues: Record<string, number> }

export interface SubsharePreview {
  settlement: { totalPaise: number; subTotalPaise: number; poolPaise: number };
  /** Every member's share this cycle: subs get their capped fixed amount, everyone else their pool share. */
  shareByUser: Record<string, number>;
  /** The fixed amount actually applied per sub, after capping at the remaining total in input order. */
  fixedByUser: Record<string, number>;
}

/** `subUserIdsInOrder` must be in listUsers order: fixed amounts are capped against the remaining total in that order. */
export function previewSubshares(subUserIdsInOrder: string[], fixedPaise: Record<string, number>, expenseTxns: SubTxnLike[]): SubsharePreview {
  const totalPaise = expenseTxns.reduce((a, t) => a + t.amountPaise, 0);

  const normalWeight: Record<string, number> = {};
  for (const t of expenseTxns) {
    const s = shares(t.amountPaise, t.splitAmong, t.splitType, t.splitValues);
    for (const id of Object.keys(s)) normalWeight[id] = (normalWeight[id] ?? 0) + s[id];
  }

  const fixedByUser: Record<string, number> = {};
  let remaining = totalPaise;
  for (const id of subUserIdsInOrder) {
    const capped = Math.max(0, Math.min(fixedPaise[id] ?? 0, remaining));
    fixedByUser[id] = capped;
    remaining -= capped;
  }
  const poolPaise = remaining;
  const subTotalPaise = totalPaise - remaining;

  const nonSubIds = Object.keys(normalWeight);
  const pool = shares(poolPaise, nonSubIds, 'SHARES', normalWeight);
  const shareByUser: Record<string, number> = { ...pool };
  for (const id of subUserIdsInOrder) shareByUser[id] = fixedByUser[id];

  return { settlement: { totalPaise, subTotalPaise, poolPaise }, shareByUser, fixedByUser };
}
