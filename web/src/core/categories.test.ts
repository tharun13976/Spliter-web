import { describe, expect, it } from 'vitest';
import { vector } from './vectors';
import { CATEGORIES, INCOME_CATEGORIES, expenseCategories } from './categories';
import { budgetUse, shiftMonth, summarize, trend, type EntryLike } from './personal';

describe('categories.json', () => {
  const v = vector<{ categories: string[]; income: string[] }>('categories.json');
  it('matches the shared list and order', () => expect([...CATEGORIES]).toEqual(v.categories));
  it('matches the income categories', () => expect([...INCOME_CATEGORIES]).toEqual(v.income));
  it('expense list has no income categories', () => expect(expenseCategories()).toEqual(v.categories.filter(c => !v.income.includes(c))));
});

const e = (date: string, amountPaise: number, category: string, entryType: 'Expense' | 'Income' = 'Expense', kind = 'EXPENSE'): EntryLike => ({ date, amountPaise, category, entryType, kind });

describe('personal reports', () => {
  const entries = [
    e('2026-03-01', 5000000, 'Salary', 'Income'),
    e('2026-03-02', 120000, 'Food'),
    e('2026-03-10', 80000, 'Food'),
    e('2026-03-11', 30000, 'Fuel'),
    e('2026-03-12', 99900, 'Other', 'Expense', 'PAYMENT'),
    e('2026-02-05', 70000, 'Rent'),
  ];
  it('summarizes a month, skipping payments', () => {
    const s = summarize(entries, '2026-03');
    expect(s.incomePaise).toBe(5000000);
    expect(s.expensePaise).toBe(230000);
    expect(s.netPaise).toBe(4770000);
    expect(s.byCategory).toEqual([{ category: 'Food', paise: 200000 }, { category: 'Fuel', paise: 30000 }]);
  });
  it('shifts months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2025-12', 1)).toBe('2026-01');
  });
  it('builds a 6-month trend, oldest first', () => {
    const t = trend(entries, '2026-03');
    expect(t.map(x => x.month)).toEqual(['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
    expect(t[4].expensePaise).toBe(70000);
    expect(t[5].expensePaise).toBe(230000);
  });
  it('computes budget use', () => {
    const u = budgetUse([{ category: 'Food', monthlyPaise: 150000 }, { category: 'Fuel', monthlyPaise: 0 }, { category: 'Rent', monthlyPaise: 10000 }], summarize(entries, '2026-03'));
    expect(u).toEqual([
      { category: 'Food', budgetPaise: 150000, spentPaise: 200000, percent: 133, over: true },
      { category: 'Rent', budgetPaise: 10000, spentPaise: 0, percent: 0, over: false },
    ]);
  });
});
