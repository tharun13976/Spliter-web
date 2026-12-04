/**
 * Group Expenses tab (AGENT_BUILD_SPEC.md §8.3): client-side filter/sort over the snapshot's
 * transactions, newest first by default, with removable filter chips, a result/total caption, and
 * edit/delete gated by `core/permissions.ts`. Payment rows never count toward spending.
 */
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { Txn } from '@/api/spliter-api';
import { formatRupees } from '@/core/money';
import { canDeleteTxn, canEditTxn } from '@/core/permissions';
import { SpliterError } from '@/api/client';
import { ExpenseForm, type ExpenseFormValues } from './ExpenseForm';
import type { GroupOutletContext } from './GroupShell';

type TypeFilter = 'ALL' | 'EXPENSE' | 'PAYMENT';
type SortKey = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

export default function ExpensesTab() {
  const { groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const [payerFilter, setPayerFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [sort, setSort] = useState<SortKey>('DATE_DESC');
  const [editing, setEditing] = useState<Txn | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const visible = useMemo(() => {
    let rows = [...snapshot.transactions];
    if (payerFilter !== 'ALL') rows = rows.filter((t) => t.paidBy === payerFilter);
    if (typeFilter !== 'ALL') rows = rows.filter((t) => t.kind === typeFilter);
    rows.sort((a, b) => {
      if (sort === 'DATE_DESC') return b.date.localeCompare(a.date) || 0;
      if (sort === 'DATE_ASC') return a.date.localeCompare(b.date) || 0;
      if (sort === 'AMOUNT_DESC') return b.amountPaise - a.amountPaise;
      return a.amountPaise - b.amountPaise;
    });
    return rows;
  }, [snapshot.transactions, payerFilter, typeFilter, sort]);

  const total = visible.filter((t) => t.kind === 'EXPENSE').reduce((a, t) => a + t.amountPaise, 0);
  const nameOf = (userId: string) => snapshot.members.find((m) => m.userId === userId)?.name ?? userId;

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
    <section>
      <div>
        <label htmlFor="filter-payer">Paid by</label>
        <select id="filter-payer" value={payerFilter} onChange={(e) => setPayerFilter(e.target.value)}>
          <option value="ALL">Everyone</option>
          {snapshot.members.filter((m) => m.role !== 'Sub').map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
        </select>

        <label htmlFor="filter-type">Type</label>
        <select id="filter-type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}>
          <option value="ALL">All</option>
          <option value="EXPENSE">Expenses</option>
          <option value="PAYMENT">Payments</option>
        </select>

        <label htmlFor="filter-sort">Sort</label>
        <select id="filter-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="DATE_DESC">Newest first</option>
          <option value="DATE_ASC">Oldest first</option>
          <option value="AMOUNT_DESC">Amount: high to low</option>
          <option value="AMOUNT_ASC">Amount: low to high</option>
        </select>
      </div>

      <p>{visible.length} entr{visible.length === 1 ? 'y' : 'ies'} · {formatRupees(total)} spent</p>
      {actionError && <p role="alert">{actionError}</p>}

      <ul>
        {visible.map((t) => (
          <li key={t.id}>
            <strong>{t.item || (t.kind === 'PAYMENT' ? 'Settlement' : 'Expense')}</strong> — {formatRupees(t.amountPaise)}
            {' '}({t.date}, paid by {nameOf(t.paidBy)}{t.kind === 'EXPENSE' ? `, split ${t.splitType.toLowerCase()} among ${t.splitAmong.length}` : ` to ${nameOf(t.splitAmong[0])}`})
            {t.paymentMode === 'ONLINE' && t.paymentApp && ` · ${t.paymentApp}`}
            {' '}
            {canEditTxn(ctx, t) && <button type="button" onClick={() => setEditing(t)}>Edit</button>}
            {canDeleteTxn(ctx, t) && <button type="button" disabled={busyId === t.id} onClick={() => deleteTxn(t)}>Delete</button>}
            {!canEditTxn(ctx, t) && !canDeleteTxn(ctx, t) && ctx.locked && <em> (group locked)</em>}
          </li>
        ))}
      </ul>
    </section>
  );
}
