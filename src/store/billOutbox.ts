/**
 * Pending `markBillPaid` records (AGENT_BUILD_SPEC.md §11.3): "Mark paid" to a group/Ledger is a
 * two-step transaction — create the expense first, then tell the bill about it. If the app closes or
 * the connection drops between those two calls, this record lets the next launch finish step 2 only
 * (never re-create the expense) by reusing the exact backend/group/bill/txn identity.
 */
import { dbDelete, dbGetAll, dbSet } from './database';

export interface PendingBillPaid {
  id: string; // requestId used for the expense write; also the record key
  backendId: string;
  groupId: string;
  billId: string;
  dueDate: string;
  amountPaise?: number;
  spaceKind: 'PERSONAL' | 'GROUP';
  txnId: string;
  createdAt: number;
}

export async function addPendingBillPaid(p: PendingBillPaid): Promise<void> {
  await dbSet('billOutbox', p.id, p);
}
export async function removePendingBillPaid(id: string): Promise<void> {
  await dbDelete('billOutbox', id);
}
export async function listPendingBillPaid(): Promise<PendingBillPaid[]> {
  return dbGetAll<PendingBillPaid>('billOutbox');
}
