/**
 * Ledger Entries (AGENT_BUILD_SPEC.md §11.2): Income/Expense toggle, category chips, search/sort/date
 * filters, add/edit/delete — no split-member UI, every write sends `paidBy:'self'`/`splitAmong:['self']`.
 */
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { Txn } from '@/api/spliter-api';
import { formatRupees } from '@/core/money';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/core/categories';
import { SpliterError } from '@/api/client';
import { LedgerEntryForm, type LedgerEntryValues } from './LedgerEntryForm';
import type { LedgerOutletContext } from './LedgerShell';

type TypeFilter = 'ALL' | 'Expense' | 'Income';
type SortKey = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

export default function LedgerEntriesPage() {
  const { groupId, snapshot, client, refresh } = useOutletContext<LedgerOutletContext>();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('DATE_DESC');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const chips = typeFilter === 'Income' ? INCOME_CATEGORIES : typeFilter === 'Expense' ? EXPENSE_CATEGORIES : [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

  const visible = useMemo(() => {
    let rows = [...snapshot.transactions];
    if (typeFilter !== 'ALL') rows = rows.filter((t) => (t.entryType ?? 'Expense') === typeFilter);
    if (categoryFilter !== 'ALL') rows = rows.filter((t) => t.category === categoryFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter((t) => t.item.toLowerCase().includes(q) || (t.category ?? '').toLowerCase().includes(q));
    }
    rows.sort((a, b) => {
      if (sort === 'DATE_DESC') return b.date.localeCompare(a.date);
      if (sort === 'DATE_ASC') return a.date.localeCompare(b.date);
      if (sort === 'AMOUNT_DESC') return b.amountPaise - a.amountPaise;
      return a.amountPaise - b.amountPaise;
    });
    return rows;
  }, [snapshot.transactions, typeFilter, categoryFilter, search, sort]);

  async function submitNew(values: LedgerEntryValues) {
    setBusyId('new');
    setActionError(null);
    try {
      await client.call('addExpense', {
        groupId, date: values.date, item: values.item, amount: values.amountPaise / 100,
        paidBy: 'self', splitAmong: ['self'], entryType: values.entryType, category: values.category,
      });
      setAdding(false);
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't save that entry");
    } finally {
      setBusyId(null);
    }
  }

  async function submitEdit(values: LedgerEntryValues) {
    if (!editing) return;
    setBusyId(editing.id);
    setActionError(null);
    try {
      await client.call('updateExpense', {
        groupId, transactionId: editing.id, date: values.date, item: values.item, amount: values.amountPaise / 100,
        paidBy: 'self', splitAmong: ['self'], entryType: values.entryType, category: values.category,
      });
      setEditing(null);
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't save that change");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(t: Txn) {
    if (!confirm('Delete this entry? This cannot be undone.')) return;
    setBusyId(t.id);
    setActionError(null);
    try {
      await client.call('deleteExpense', { groupId, transactionId: t.id });
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't delete that entry");
    } finally {
      setBusyId(null);
    }
  }

  if (adding) {
    return (
      <section>
        <LedgerEntryForm busy={busyId === 'new'} error={actionError} submitLabel="Save entry" onSubmit={submitNew} onCancel={() => setAdding(false)} />
      </section>
    );
  }

  if (editing) {
    return (
      <section>
        <LedgerEntryForm initial={editing} busy={busyId === editing.id} error={actionError} submitLabel="Save changes" onSubmit={submitEdit} onCancel={() => setEditing(null)} />
      </section>
    );
  }

  return (
    <section>
      <button type="button" onClick={() => setAdding(true)}>Add entry</button>

      <div>
        <label htmlFor="le-filter-type">Type</label>
        <select id="le-filter-type" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value as TypeFilter); setCategoryFilter('ALL'); }}>
          <option value="ALL">All</option>
          <option value="Expense">Expense</option>
          <option value="Income">Income</option>
        </select>

        <label htmlFor="le-filter-category">Category</label>
        <select id="le-filter-category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="ALL">All categories</option>
          {chips.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <label htmlFor="le-search">Search</label>
        <input id="le-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Item or category" />

        <label htmlFor="le-sort">Sort</label>
        <select id="le-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="DATE_DESC">Newest first</option>
          <option value="DATE_ASC">Oldest first</option>
          <option value="AMOUNT_DESC">Amount: high to low</option>
          <option value="AMOUNT_ASC">Amount: low to high</option>
        </select>
      </div>

      <p>{visible.length} entr{visible.length === 1 ? 'y' : 'ies'}</p>
      {actionError && <p role="alert">{actionError}</p>}

      <ul>
        {visible.map((t) => {
          const isIncome = t.entryType === 'Income';
          return (
            <li key={t.id}>
              <span style={{ color: isIncome ? 'green' : 'crimson' }}>{isIncome ? '+' : '−'}{formatRupees(t.amountPaise)}</span>
              {' '}<strong>{t.item}</strong> — {t.category ?? 'Other'} ({t.date})
              {' '}
              <button type="button" onClick={() => setEditing(t)}>Edit</button>
              <button type="button" disabled={busyId === t.id} onClick={() => remove(t)}>Delete</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
