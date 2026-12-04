/**
 * Ledger Budgets (AGENT_BUILD_SPEC.md §11.2): list/save monthly paise by expense category. Usage is
 * computed client-side from the current month's cached transactions; a zero or missing budget reads
 * "not set," never 0%.
 */
import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { formatRupees, parseRupees } from '@/core/money';
import { EXPENSE_CATEGORIES } from '@/core/categories';
import { SpliterError } from '@/api/client';
import type { LedgerOutletContext } from './LedgerShell';

export default function LedgerBudgetsPage() {
  const { groupId, snapshot, client } = useOutletContext<LedgerOutletContext>();
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingCategory, setSavingCategory] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    client.call('listBudgets', { groupId }).then((rows) => {
      if (cancelled) return;
      const map: Record<string, number> = {};
      for (const r of rows) map[r.category] = r.monthlyPaise;
      setBudgets(map);
      setDrafts(Object.fromEntries(Object.entries(map).map(([c, p]) => [c, String(p / 100)])));
      setLoading(false);
    }).catch((e) => { if (!cancelled) { setError(e instanceof SpliterError ? e.message : "Couldn't load budgets"); setLoading(false); } });
    return () => { cancelled = true; };
  }, [client, groupId]);

  const thisMonth = new Date().toISOString().slice(0, 7);
  const spentByCategory = useMemo(() => {
    const out = new Map<string, number>();
    for (const t of snapshot.transactions) {
      if (t.entryType === 'Income' || t.date.slice(0, 7) !== thisMonth) continue;
      const cat = t.category || 'Other';
      out.set(cat, (out.get(cat) ?? 0) + t.amountPaise);
    }
    return out;
  }, [snapshot.transactions, thisMonth]);

  async function save(category: string) {
    const text = (drafts[category] ?? '').trim();
    const monthlyPaise = text === '' ? 0 : parseRupees(text);
    if (monthlyPaise === null) { setError('Enter a valid amount'); return; }
    setSavingCategory(category);
    setError(null);
    try {
      await client.call('saveBudget', { groupId, category, monthlyPaise });
      setBudgets((b) => ({ ...b, [category]: monthlyPaise }));
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't save that budget");
    } finally {
      setSavingCategory(null);
    }
  }

  if (loading) return <p>Loading…</p>;

  return (
    <section>
      <h2>Monthly budgets</h2>
      {error && <p role="alert">{error}</p>}
      <table>
        <thead>
          <tr><th>Category</th><th>Budget</th><th>Spent this month</th><th /></tr>
        </thead>
        <tbody>
          {EXPENSE_CATEGORIES.map((cat) => {
            const budget = budgets[cat] ?? 0;
            const spent = spentByCategory.get(cat) ?? 0;
            const usage = budget > 0 ? `${Math.round((spent / budget) * 100)}%` : 'not set';
            return (
              <tr key={cat}>
                <td>{cat}</td>
                <td>
                  <label htmlFor={`budget-${cat}`} className="sr-only">Monthly budget for {cat}</label>
                  <input
                    id={`budget-${cat}`}
                    inputMode="decimal"
                    value={drafts[cat] ?? ''}
                    placeholder="Not set"
                    onChange={(e) => setDrafts((d) => ({ ...d, [cat]: e.target.value }))}
                    style={{ width: 80 }}
                  />
                  <button type="button" disabled={savingCategory === cat} onClick={() => save(cat)}>
                    {savingCategory === cat ? 'Saving…' : 'Save'}
                  </button>
                </td>
                <td>{formatRupees(spent)} ({usage})</td>
                <td />
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
