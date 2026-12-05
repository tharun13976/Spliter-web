/**
 * Cross-backend bills (AGENT_BUILD_SPEC.md §11.3). `listBills` is account-wide per backend (no
 * `groupId`), so — like Home — one call per signed-in backend runs in parallel and a failed backend
 * only loses its own bills, never the others'.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Bill, BillPayment } from '@/api/spliter-api';
import { clientRegistry, SpliterError } from '@/api/client';
import { useSessionStore, type BackendSession } from '@/store/session';
import { emitSessionEnded } from '@/store/authEvents';
import { listPendingBillPaid, removePendingBillPaid } from '@/store/billOutbox';

export interface BillEntry extends Bill { backendId: string }
export interface PaymentEntry extends BillPayment { backendId: string }

export function useBills() {
  const sessions = useSessionStore((s) => s.sessions);
  const hydrated = useSessionStore((s) => s.hydrated);
  const [bills, setBills] = useState<BillEntry[]>([]);
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const retryPending = useCallback(async () => {
    const pending = await listPendingBillPaid();
    for (const p of pending) {
      const session = sessions[p.backendId];
      if (!session) continue;
      const client = clientRegistry.get(p.backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(p.backendId) });
      try {
        await client.call('markBillPaid', { billId: p.billId, dueDate: p.dueDate, amountPaise: p.amountPaise, spaceKind: p.spaceKind, groupId: p.groupId, txnId: p.txnId });
        await removePendingBillPaid(p.id);
      } catch { /* try again next time */ }
    }
  }, [sessions]);

  const loadOne = useCallback(async (session: BackendSession) => {
    const client = clientRegistry.get(session.backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(session.backendId) });
    try {
      const result = await client.call('listBills', {});
      setBills((prev) => [...prev.filter((b) => b.backendId !== session.backendId), ...result.bills.map((b) => ({ ...b, backendId: session.backendId }))]);
      setPayments((prev) => [...prev.filter((p) => p.backendId !== session.backendId), ...result.payments.map((p) => ({ ...p, backendId: session.backendId }))]);
      setErrors((prev) => { const { [session.backendId]: _drop, ...rest } = prev; return rest; });
    } catch (e) {
      setErrors((prev) => ({ ...prev, [session.backendId]: e instanceof SpliterError ? e.message : "Couldn't load bills for this account" }));
    }
  }, []);

  const refresh = useCallback(async () => {
    const list = Object.values(sessions);
    if (list.length === 0) { setBills([]); setPayments([]); return; }
    setLoading(true);
    await retryPending();
    await Promise.allSettled(list.map(loadOne));
    setLoading(false);
  }, [sessions, loadOne, retryPending]);

  useEffect(() => {
    if (hydrated) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, Object.keys(sessions).join(',')]);

  return { bills, payments, errors, loading, refresh };
}
