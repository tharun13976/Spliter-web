import { shares, type SplitType } from '../api/money.ts';

/**
 * Sub-member maths (spec §5), a port of `calc_` / `allocate_` in Code.gs. Integer paise only.
 * Sub-members pay a fixed amount set by the admin; the rest of the total is split among everyone else
 * in proportion to their normal shares. Recorded payments (settle-ups) are applied last.
 */
export interface SubUser { userId: string; name?: string; status: string; role: string }
export interface SubTxn {
  amountPaise: number; paidBy: string; splitAmong: string[]; splitType: SplitType;
  splitValues: Record<string, number>; kind: 'EXPENSE' | 'PAYMENT';
}
export interface SubSettlement { totalPaise: number; subTotalPaise: number; poolPaise: number }
export interface SubBalance { userId: string; role: string; paidPaise: number; sharePaise: number; balancePaise: number; fixedPaise: number }
export interface SubResult { settlement: SubSettlement; balances: SubBalance[] }

/** Largest-remainder split of `total` by `weights`; always adds up to `total` (ties go to the earlier index). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const out = weights.map(() => 0);
  if (!(sum > 0) || !(total > 0)) return out;
  const parts = weights.map((w, i) => ({ i, q: Math.floor((total * w) / sum), r: (total * w) % sum }));
  const left = total - parts.reduce((a, p) => a + p.q, 0);
  [...parts].sort((a, b) => b.r - a.r || a.i - b.i).slice(0, left).forEach(p => { p.q += 1; });
  parts.forEach(p => { out[p.i] = p.q; });
  return out;
}

export function applySubAmounts(users: SubUser[], txns: SubTxn[], fixed: Record<string, number> = {}): SubResult {
  const paid: Record<string, number> = {}, share: Record<string, number> = {};
  const payPaid: Record<string, number> = {}, payShare: Record<string, number> = {};
  let total = 0;
  const add = (m: Record<string, number>, k: string, v: number) => { m[k] = (m[k] ?? 0) + v; };

  for (const t of txns) {
    const sh = shares(t.amountPaise, t.splitAmong, t.splitType, t.splitValues);
    if (t.kind === 'PAYMENT') {
      add(payPaid, t.paidBy, t.amountPaise);
      for (const id of Object.keys(sh)) add(payShare, id, sh[id]);
    } else {
      total += t.amountPaise;
      add(paid, t.paidBy, t.amountPaise);
      for (const id of Object.keys(sh)) add(share, id, sh[id]);
    }
  }

  const subs = users.filter(u => u.role === 'Sub');
  const fx: Record<string, number> = {};
  let settlement: SubSettlement = { totalPaise: total, subTotalPaise: 0, poolPaise: total };
  let finalShare = share;

  if (subs.length > 0) {
    let left = total;
    for (const u of subs) {
      const f = Math.min(Math.max(0, fixed[u.userId] || 0), left);
      fx[u.userId] = f; left -= f;
    }
    let reg = users.filter(u => u.role !== 'Sub' && (share[u.userId] ?? 0) > 0);
    let weights = reg.map(u => share[u.userId]);
    if (!weights.some(w => w > 0)) {
      reg = users.filter(u => u.role !== 'Sub' && u.status === 'Active');
      weights = reg.map(() => 1);
    }
    const alloc = allocate(left, weights);
    finalShare = {};
    reg.forEach((u, i) => { finalShare[u.userId] = alloc[i]; });
    subs.forEach(u => { finalShare[u.userId] = fx[u.userId]; });
    settlement = { totalPaise: total, subTotalPaise: total - left, poolPaise: left };
  }

  const balances = users
    .filter(u => u.status === 'Active' || paid[u.userId] || finalShare[u.userId] || payPaid[u.userId] || payShare[u.userId])
    .map(u => {
      const p = (paid[u.userId] ?? 0) + (payPaid[u.userId] ?? 0);
      const s = (finalShare[u.userId] ?? 0) + (payShare[u.userId] ?? 0);
      return { userId: u.userId, role: u.role || 'Member', paidPaise: p, sharePaise: s, balancePaise: p - s, fixedPaise: u.role === 'Sub' ? fx[u.userId] ?? 0 : 0 };
    });
  return { settlement, balances };
}
