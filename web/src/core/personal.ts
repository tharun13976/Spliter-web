/** Client-side reports for a personal space (there is no report API). All amounts are integer paise. */
export interface EntryLike { date: string; amountPaise: number; kind?: string; category?: string; entryType?: 'Expense' | 'Income' }

export const monthOf = (date: string) => date.slice(0, 7);

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

const counts = (e: EntryLike) => e.kind !== 'PAYMENT';
export const isIncome = (e: EntryLike) => e.entryType === 'Income';

export interface MonthSummary { incomePaise: number; expensePaise: number; netPaise: number; byCategory: { category: string; paise: number }[] }

export function summarize(entries: EntryLike[], month: string): MonthSummary {
  let income = 0, expense = 0;
  const cats = new Map<string, number>();
  for (const e of entries) {
    if (!counts(e) || monthOf(e.date) !== month) continue;
    if (isIncome(e)) income += e.amountPaise;
    else {
      expense += e.amountPaise;
      const c = e.category || 'Other';
      cats.set(c, (cats.get(c) ?? 0) + e.amountPaise);
    }
  }
  const byCategory = [...cats].map(([category, paise]) => ({ category, paise })).sort((a, b) => b.paise - a.paise || a.category.localeCompare(b.category));
  return { incomePaise: income, expensePaise: expense, netPaise: income - expense, byCategory };
}

/** Oldest first, ending at `endMonth`. */
export function trend(entries: EntryLike[], endMonth: string, months = 6): { month: string; incomePaise: number; expensePaise: number }[] {
  const out: { month: string; incomePaise: number; expensePaise: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const month = shiftMonth(endMonth, -i);
    const s = summarize(entries, month);
    out.push({ month, incomePaise: s.incomePaise, expensePaise: s.expensePaise });
  }
  return out;
}

export interface BudgetUse { category: string; budgetPaise: number; spentPaise: number; percent: number; over: boolean }

/** Budgets with a monthly amount of 0 are ignored. Percent is whole numbers and can pass 100. */
export function budgetUse(budgets: { category: string; monthlyPaise: number }[], summary: MonthSummary): BudgetUse[] {
  const spent = new Map(summary.byCategory.map(c => [c.category, c.paise]));
  return budgets.filter(b => b.monthlyPaise > 0).map(b => {
    const s = spent.get(b.category) ?? 0;
    return { category: b.category, budgetPaise: b.monthlyPaise, spentPaise: s, percent: Math.floor((s * 100) / b.monthlyPaise), over: s > b.monthlyPaise };
  });
}
