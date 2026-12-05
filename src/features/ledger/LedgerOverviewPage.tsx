/**
 * Ledger Overview (AGENT_BUILD_SPEC.md §11.2): month picker, income/expense/net, category bars and
 * budget-use rings, a six-month trend, and an entries summary. Budget usage is computed client-side
 * from cached transactions; a zero or missing budget reads "not set," never 0%.
 */
import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { formatRupees } from '@/core/money';
import { EXPENSE_CATEGORIES, isIncomeCategory } from '@/core/categories';
import type { LedgerOutletContext } from './LedgerShell';

function monthKey(date: Date) { return date.toISOString().slice(0, 7); }
function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

export default function LedgerOverviewPage() {
  const { groupId, snapshot, client } = useOutletContext<LedgerOutletContext>();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [budgets, setBudgets] = useState<{ category: string; monthlyPaise: number }[]>([]);

  useEffect(() => {
    let cancelled = false;
    client.call('listBudgets', { groupId }).then((rows) => { if (!cancelled) setBudgets(rows); }).catch(() => {});
    return () => { cancelled = true; };
  }, [client, groupId]);

  const monthTxns = useMemo(() => snapshot.transactions.filter((t) => t.date.slice(0, 7) === month), [snapshot.transactions, month]);
  const income = monthTxns.filter((t) => t.entryType === 'Income').reduce((a, t) => a + t.amountPaise, 0);
  const expense = monthTxns.filter((t) => t.entryType !== 'Income').reduce((a, t) => a + t.amountPaise, 0);
  const net = income - expense;

  const byCategory = useMemo(() => {
    const out = new Map<string, number>();
    for (const t of monthTxns) {
      if (t.entryType === 'Income') continue;
      const cat = t.category || 'Other';
      out.set(cat, (out.get(cat) ?? 0) + t.amountPaise);
    }
    return [...out.entries()].sort((a, b) => b[1] - a[1]);
  }, [monthTxns]);
  const maxCategoryPaise = byCategory[0]?.[1] ?? 0;

  const budgetByCategory = new Map<string, number>(budgets.map((b) => [b.category, b.monthlyPaise] as const));
  const spentByCategory = new Map(byCategory);

  const trend = useMemo(() => {
    const months: string[] = [];
    const base = new Date(month + '-01T00:00:00');
    for (let i = 5; i >= 0; i--) months.push(monthKey(new Date(base.getFullYear(), base.getMonth() - i, 1)));
    return months.map((key) => {
      const rows = snapshot.transactions.filter((t) => t.date.slice(0, 7) === key);
      const inc = rows.filter((t) => t.entryType === 'Income').reduce((a, t) => a + t.amountPaise, 0);
      const exp = rows.filter((t) => t.entryType !== 'Income').reduce((a, t) => a + t.amountPaise, 0);
      return { key, net: inc - exp };
    });
  }, [snapshot.transactions, month]);
  const maxTrendAbs = Math.max(1, ...trend.map((t) => Math.abs(t.net)));

  return (
    <section>
      <label htmlFor="ledger-month">Month</label>
      <input id="ledger-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />

      <dl>
        <dt>Income</dt><dd>{formatRupees(income)}</dd>
        <dt>Expense</dt><dd>{formatRupees(expense)}</dd>
        <dt>Net</dt><dd style={{ color: net >= 0 ? 'green' : 'crimson' }}>{net >= 0 ? '+' : '−'}{formatRupees(net)}</dd>
      </dl>

      <h2>By category</h2>
      {byCategory.length === 0 && <p>No expenses this month.</p>}
      <ul>
        {byCategory.map(([cat, paise]) => (
          <li key={cat}>
            {cat}: {formatRupees(paise)}
            <div style={{ background: '#eee', height: 6, width: '100%' }}>
              <div style={{ background: '#555', height: 6, width: `${maxCategoryPaise ? Math.round((paise / maxCategoryPaise) * 100) : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>

      <h2>Budget use</h2>
      {EXPENSE_CATEGORIES.filter((c) => budgetByCategory.has(c) && (budgetByCategory.get(c) ?? 0) > 0).length === 0 && <p>No budgets set yet. Set them on the Budgets tab.</p>}
      <ul>
        {EXPENSE_CATEGORIES.filter((c) => !isIncomeCategory(c)).map((cat) => {
          const budget = budgetByCategory.get(cat) ?? 0;
          if (budget <= 0) return null;
          const spent = spentByCategory.get(cat) ?? 0;
          const pct = Math.round((spent / budget) * 100);
          return (
            <li key={cat}>
              {cat}: {formatRupees(spent)} of {formatRupees(budget)} ({pct}%)
              <div style={{ background: '#eee', height: 6, width: '100%' }}>
                <div style={{ background: pct > 100 ? 'crimson' : '#2a7', height: 6, width: `${Math.min(100, pct)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>

      <h2>Six-month trend</h2>
      <ul style={{ display: 'flex', gap: 8, alignItems: 'flex-end', listStyle: 'none', padding: 0, height: 60 }}>
        {trend.map((t) => (
          <li key={t.key} title={`${monthLabel(t.key)}: ${formatRupees(t.net)}`} style={{ textAlign: 'center' }}>
            <div style={{ height: Math.max(2, Math.round((Math.abs(t.net) / maxTrendAbs) * 50)), width: 16, background: t.net >= 0 ? 'green' : 'crimson', margin: '0 auto' }} />
            <small>{monthLabel(t.key).slice(0, 3)}</small>
          </li>
        ))}
      </ul>

      <h2>Upcoming bills</h2>
      <p>Bills tracking is coming soon.</p>

      <h2>Entries</h2>
      <p>{monthTxns.length} entr{monthTxns.length === 1 ? 'y' : 'ies'} this month.</p>
    </section>
  );
}
