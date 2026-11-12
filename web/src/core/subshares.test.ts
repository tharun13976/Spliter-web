import { describe, expect, it } from 'vitest';
import { vector } from './vectors';
import { allocate, applySubAmounts, type SubTxn, type SubUser } from './subshares';

interface VUser { User_ID: string; Status: string; Role: string }
interface VTxn { amountPaise: number; paidBy: string; splitAmong: string[]; splitType: SubTxn['splitType']; splitValues: Record<string, number>; kind: SubTxn['kind'] }
interface Scenario {
  name: string; users: VUser[]; txns: VTxn[]; fixed: Record<string, number>;
  expected: { settlement: unknown; balances: unknown[] };
}

describe('subshares.json', () => {
  const { scenarios } = vector<{ scenarios: Scenario[] }>('subshares.json');
  it('has scenarios', () => expect(scenarios.length).toBeGreaterThan(0));
  for (const s of scenarios) {
    it(s.name, () => {
      const users: SubUser[] = s.users.map(u => ({ userId: u.User_ID, status: u.Status, role: u.Role }));
      const r = applySubAmounts(users, s.txns, s.fixed);
      expect(r.settlement).toEqual(s.expected.settlement);
      expect(r.balances).toEqual(s.expected.balances);
    });
  }
});

describe('property: balances always sum to zero', () => {
  // small deterministic PRNG so failures are reproducible
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

  it('1000 random cases', () => {
    for (let n = 0; n < 1000; n++) {
      const regCount = int(1, 5), subCount = int(0, 3);
      const users: SubUser[] = [];
      for (let i = 0; i < regCount; i++) users.push({ userId: `R${i}`, status: 'Active', role: i === 0 ? 'Admin' : 'Member' });
      for (let i = 0; i < subCount; i++) users.push({ userId: `S${i}`, status: 'Active', role: 'Sub' });
      const regIds = users.filter(u => u.role !== 'Sub').map(u => u.userId);
      const txns: SubTxn[] = [];
      for (let i = 0, k = int(0, 6); i < k; i++) {
        const among = regIds.filter(() => rnd() < 0.7);
        const splitAmong = among.length ? among : [regIds[0]];
        const type = (['EQUAL', 'SHARES', 'PERCENT', 'EXACT'] as const)[int(0, 3)];
        const amountPaise = int(1, 500000);
        const splitValues: Record<string, number> = {};
        if (type === 'SHARES' || type === 'PERCENT') splitAmong.forEach(id => { splitValues[id] = int(1, 5); });
        const exactOk = type === 'EXACT';
        let amt = amountPaise;
        if (exactOk) { // exact amounts must add up to the total
          const w = splitAmong.map(() => int(1, 5)), sum = w.reduce((a, b) => a + b, 0);
          const parts = allocate(amt, w); splitAmong.forEach((id, j) => { splitValues[id] = parts[j]; });
          expect(parts.reduce((a, b) => a + b, 0)).toBe(amt); void sum;
        }
        const everyone = users.map(u => u.userId);
        txns.push({ amountPaise: amt, paidBy: everyone[int(0, everyone.length - 1)], splitAmong, splitType: type, splitValues, kind: 'EXPENSE' });
      }
      if (regCount > 1 && rnd() < 0.3) txns.push({ amountPaise: int(1, 10000), paidBy: 'R1', splitAmong: ['R0'], splitType: 'EQUAL', splitValues: {}, kind: 'PAYMENT' });
      const fixed: Record<string, number> = {};
      users.filter(u => u.role === 'Sub').forEach(u => { fixed[u.userId] = int(0, 300000); });

      const r = applySubAmounts(users, txns, fixed);
      const sum = r.balances.reduce((a, b) => a + b.balancePaise, 0);
      expect(sum, `case ${n}`).toBe(0);
      expect(r.settlement.subTotalPaise + r.settlement.poolPaise).toBe(r.settlement.totalPaise);
    }
  });
});

describe('allocate', () => {
  it('adds up exactly and breaks ties by order', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
    expect(allocate(10, [0, 0])).toEqual([0, 0]);
  });
});
