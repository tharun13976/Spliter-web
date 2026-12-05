/**
 * Money maths for the PWA: identical to SplitMath.kt / SettlementCalculator.kt and to the backend (`shares_`, `balancesFrom_`, `suggestions_`).
 * Everything is integer paise. Verified against docs/test-vectors/{splits,balances}.json by tests.
 * Adapted from needed/docs/pwa/money.ts (AGENT_BUILD_SPEC.md §2.3). Keep calculation logic framework-free.
 */
export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT' | 'SHARES';
export interface TxnLike { paidBy: string; amountPaise: number; splitAmong: string[]; splitType: SplitType; splitValues: Record<string, number> }
export interface MemberLike { userId: string; name: string; active: boolean }
export interface BalanceRow { userId: string; name: string; paidPaise: number; sharePaise: number; balancePaise: number }
export interface Suggestion { fromId: string; from: string; toId: string; to: string; paise: number }

export function equalShares(total: number, ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (ids.length === 0) return out;
  const base = Math.floor(total / ids.length);
  const rem = total - base * ids.length;
  ids.forEach((id, i) => { out[id] = (out[id] ?? 0) + base + (i < rem ? 1 : 0); });
  return out;
}

/** Each person's share in paise. Always adds up to `total`. */
export function shares(total: number, ids: string[], type: SplitType, values: Record<string, number>): Record<string, number> {
  if (ids.length === 0) return {};
  if (type === 'EXACT' && Object.keys(values).length > 0) {
    const out: Record<string, number> = {};
    ids.forEach(id => { out[id] = (out[id] ?? 0) + (values[id] ?? 0); });
    return out;
  }
  if (type === 'PERCENT' || type === 'SHARES') {
    const w = ids.map(id => values[id] ?? 0);
    const sum = w.reduce((a, b) => a + b, 0);
    if (sum > 0) {
      // Floor each cut, then give the leftover paise to the biggest fractional remainders (ties: list order)
      const q = w.map(x => Math.floor((total * x) / sum));
      const r = w.map(x => (total * x) % sum);
      const left = total - q.reduce((a, b) => a + b, 0);
      ids.map((_, i) => i).sort((a, b) => r[b] - r[a] || a - b).slice(0, left).forEach(i => { q[i] += 1; });
      const out: Record<string, number> = {};
      ids.forEach((id, i) => { out[id] = (out[id] ?? 0) + q[i]; });
      return out;
    }
  }
  return equalShares(total, ids);
}

/** Payments (kind PAYMENT) are just expenses paid by the payer and owed by the receiver, so they need no special case here. */
export function balances(members: MemberLike[], txns: TxnLike[]): BalanceRow[] {
  const paid: Record<string, number> = {}, share: Record<string, number> = {};
  for (const t of txns) {
    paid[t.paidBy] = (paid[t.paidBy] ?? 0) + t.amountPaise;
    const s = shares(t.amountPaise, t.splitAmong, t.splitType, t.splitValues);
    for (const id of Object.keys(s)) share[id] = (share[id] ?? 0) + s[id];
  }
  return members
    .filter(m => m.active || paid[m.userId] !== undefined || share[m.userId] !== undefined)
    .map(m => {
      const p = paid[m.userId] ?? 0, s = share[m.userId] ?? 0;
      return { userId: m.userId, name: m.name, paidPaise: p, sharePaise: s, balancePaise: p - s };
    });
}

/** Fewest-transfers suggestion: biggest debtor pays biggest creditor. */
export function suggestions(bal: BalanceRow[]): Suggestion[] {
  const d = bal.filter(b => b.balancePaise < 0).map(b => ({ id: b.userId, name: b.name, amt: -b.balancePaise }));
  const c = bal.filter(b => b.balancePaise > 0).map(b => ({ id: b.userId, name: b.name, amt: b.balancePaise }));
  d.sort((a, b) => b.amt - a.amt); // Array.prototype.sort is stable, like Kotlin's sortByDescending
  c.sort((a, b) => b.amt - a.amt);
  const out: Suggestion[] = [];
  let i = 0, j = 0;
  while (i < d.length && j < c.length) {
    const amt = Math.min(d[i].amt, c[j].amt);
    out.push({ fromId: d[i].id, from: d[i].name, toId: c[j].id, to: c[j].name, paise: amt });
    d[i].amt -= amt; c[j].amt -= amt;
    if (d[i].amt === 0) i++;
    if (c[j].amt === 0) j++;
  }
  return out;
}

export const formatRupees = (paise: number) => `₹${Math.floor(Math.abs(paise) / 100)}.${String(Math.abs(paise) % 100).padStart(2, '0')}`;

/** "12.5" -> 1250. Null if empty, not positive, or more than 2 decimals. */
export function parseRupees(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.');
  const paise = Number(w) * 100 + Number(f.padEnd(2, '0'));
  return paise > 0 ? paise : null;
}
