/**
 * Group Expenses tab (AGENT_BUILD_SPEC.md §8.3): scope/type chips, sort, a filter panel (dates, amounts,
 * payment mode/app) with removable chips, an "n of m" caption, a detail sheet per row, and edit/delete
 * gated by `core/permissions.ts`. Payment rows never count toward spending.
 */
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { Txn } from '@/api/spliter-api';
import { formatRupees, parseRupees } from '@/core/money';
import { canDeleteTxn, canEditTxn } from '@/core/permissions';
import {
  EMPTY_FILTERS, activeFilterKeys, clearFilter, queryExpenses, splitDescription,
  type ExpenseFilters, type SortKey, type TypeFilter,
} from '@/core/expenseQuery';
import { SpliterError } from '@/api/client';
import { ExpenseForm, PAYMENT_APPS, type ExpenseFormValues } from './ExpenseForm';
import { ExpenseDetail } from './ExpenseDetail';
import type { GroupOutletContext } from './GroupShell';

const TYPE_LABELS: Record<TypeFilter, string> = { ALL: 'All', EXPENSE: 'Expenses', PAYMENT: 'Payments' };

export default function ExpensesTab() {
  const { groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const [filters, setFilters] = useState<ExpenseFilters>(EMPTY_FILTERS);
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [sort, setSort] = useState<SortKey>('DATE_DESC');
  const [editing, setEditing] = useState<Txn | null>(null);
  const [viewing, setViewing] = useState<Txn | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const visible = useMemo(() => queryExpenses(snapshot.transactions, filters, sort), [snapshot.transactions, filters, sort]);
  const nameOf = (userId: string) => snapshot.members.find((m) => m.userId === userId)?.name ?? userId;
  const setFilter = (patch: Partial<ExpenseFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const setAmount = (which: 'minPaise' | 'maxPaise', text: string) => {
    (which === 'minPaise' ? setMinText : setMaxText)(text);
    setFilter({ [which]: text.trim() === '' ? null : parseRupees(text) });
  };
  const chips = activeFilterKeys(filters);
  const clearAll = () => { setFilters(EMPTY_FILTERS); setMinText(''); setMaxText(''); };
  const onlyPayments = filters.type === 'PAYMENT';
  const total = visible.filter((t) => onlyPayments ? t.kind === 'PAYMENT' : t.kind === 'EXPENSE').reduce((a, t) => a + t.amountPaise, 0);

  function chipLabel(key: keyof ExpenseFilters): string {
    if (key === 'payer') return `Paid by ${nameOf(filters.payer)}`;
    if (key === 'type') return TYPE_LABELS[filters.type];
    if (key === 'dateFrom') return `${filters.dateFrom || '…'} to ${filters.dateTo || '…'}`;
    if (key === 'minPaise') return `${filters.minPaise !== null ? formatRupees(filters.minPaise) : '₹0'} – ${filters.maxPaise !== null ? formatRupees(filters.maxPaise) : 'any'}`;
    return filters.mode === 'ONLINE' ? 'Online' : filters.mode === 'MANUAL' ? 'Manual' : filters.mode;
  }

  async function deleteTxn(t: Txn) {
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

  async function saveEdit(values: ExpenseFormValues) {
    if (!editing) return;
    setBusyId(editing.id);
    setActionError(null);
    try {
      await client.call('updateExpense', {
        groupId, transactionId: editing.id, date: values.date, item: values.item, amount: values.amountPaise / 100,
        paidBy: values.paidBy, splitAmong: values.splitAmong, splitType: values.splitType, splitValues: values.splitValues,
        paymentMode: values.paymentMode, paymentApp: values.paymentApp, paymentAppName: values.paymentAppName,
        paymentRef: values.paymentRef, payee: values.payee,
      });
      setEditing(null);
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't save that change");
    } finally {
      setBusyId(null);
    }
  }

  if (editing) {
    return (
      <section>
        <ExpenseForm
          members={snapshot.members}
          currentUserId={snapshot.me.userId}
          initial={editing}
          busy={busyId === editing.id}
          error={actionError}
          submitLabel="Save changes"
          onSubmit={saveEdit}
          onCancel={() => setEditing(null)}
        />
      </section>
    );
  }

  return (
    <section className="expenses-page">
      <div className="filter-card">
      <div className="chip-row" role="group" aria-label="Paid by">
        <button type="button" className="chip" aria-pressed={filters.payer === 'ALL'} onClick={() => setFilter({ payer: 'ALL' })}>Everyone</button>
        {snapshot.members.filter((m) => m.role !== 'Sub').map((m) => (
          <button type="button" className="chip" key={m.userId} aria-pressed={filters.payer === m.userId} onClick={() => setFilter({ payer: m.userId })}>{m.name}</button>
        ))}
      </div>
      <div className="chip-row" role="group" aria-label="Type">
        {(Object.keys(TYPE_LABELS) as TypeFilter[]).map((k) => (
          <button type="button" className="chip" key={k} aria-pressed={filters.type === k} onClick={() => setFilter({ type: k })}>{TYPE_LABELS[k]}</button>
        ))}
      </div>
      <div className="toolbar">
        <label htmlFor="filter-sort">Sort</label>
        <select id="filter-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="DATE_DESC">Newest first</option>
          <option value="DATE_ASC">Oldest first</option>
          <option value="AMOUNT_DESC">Amount: high to low</option>
          <option value="AMOUNT_ASC">Amount: low to high</option>
        </select>
      </div>
      </div>
      <details className="filter-panel">
        <summary>Filters{chips.length > 0 ? ` (${chips.length})` : ''}</summary>
        <div className="filter-panel__grid">
          <label>From<input type="date" value={filters.dateFrom} onChange={(e) => setFilter({ dateFrom: e.target.value })} /></label>
          <label>To<input type="date" value={filters.dateTo} onChange={(e) => setFilter({ dateTo: e.target.value })} /></label>
          <label>Amount from (₹)<input inputMode="decimal" value={minText} onChange={(e) => setAmount('minPaise', e.target.value)} /></label>
          <label>Amount to (₹)<input inputMode="decimal" value={maxText} onChange={(e) => setAmount('maxPaise', e.target.value)} /></label>
          <label>Payment
            <select value={filters.mode} onChange={(e) => setFilter({ mode: e.target.value })}>
              <option value="ALL">All</option>
              <option value="ONLINE">Online</option>
              <option value="MANUAL">Manual</option>
              {PAYMENT_APPS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        </div>
      </details>
      {chips.length > 0 && (
        <div className="chip-row" aria-label="Active filters">
          {chips.map((k) => (
            <button type="button" className="chip chip--removable" key={k} aria-label={`Remove filter ${chipLabel(k)}`} onClick={() => {
              if (k === 'minPaise') { setMinText(''); setMaxText(''); }
              setFilters((f) => clearFilter(f, k));
            }}>{chipLabel(k)} ✕</button>
          ))}
          <button type="button" className="chip" onClick={clearAll}>Clear all</button>
        </div>
      )}

      <p className="muted">{visible.length} of {snapshot.transactions.length} entries · {onlyPayments ? 'Paid' : 'Spent'} {formatRupees(total)}</p>
      {actionError && <p role="alert">{actionError}</p>}
      {visible.length === 0 && <div className="empty-state"><p>No entries match.</p></div>}

      <ul className="entry-list">
        {visible.map((t) => (
          <li className="entry-row" key={t.id}>
            <button type="button" className="entry-row__main" onClick={() => setViewing(t)} aria-label={`Details for ${t.item || (t.kind === 'PAYMENT' ? 'settlement' : 'expense')}`}>
              <span className="entry-row__title">{t.kind === 'PAYMENT' ? '↔ ' : ''}{t.item || (t.kind === 'PAYMENT' ? 'Settlement' : 'Expense')}</span>
              <span className="entry-row__meta">{t.date} · {t.kind === 'PAYMENT' ? `${nameOf(t.paidBy)} → ${nameOf(t.splitAmong[0])}` : `paid by ${nameOf(t.paidBy)} · ${splitDescription(t)}`}{t.paymentMode === 'ONLINE' && t.paymentApp ? ` · ${t.paymentApp}` : ''}</span>
              <strong className="entry-row__amount">{formatRupees(t.amountPaise)}</strong>
            </button>
            <span className="entry-row__actions">
              {canEditTxn(ctx, t) && <button className="button button--quiet button--small" type="button" onClick={() => setEditing(t)}>Edit</button>}
              {canDeleteTxn(ctx, t) && <button className="button button--quiet button--small" type="button" disabled={busyId === t.id} onClick={() => deleteTxn(t)}>{t.kind === 'PAYMENT' ? 'Remove' : 'Delete'}</button>}
              {!canEditTxn(ctx, t) && !canDeleteTxn(ctx, t) && ctx.locked && <em>🔒 Locked by the admin</em>}
            </span>
          </li>
        ))}
      </ul>
      {viewing && (
        <ExpenseDetail
          txn={viewing}
          members={snapshot.members}
          ctx={ctx}
          busy={busyId === viewing.id}
          onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null); }}
          onDelete={async () => { const t = viewing; setViewing(null); await deleteTxn(t); }}
        />
      )}
    </section>
  );
}
