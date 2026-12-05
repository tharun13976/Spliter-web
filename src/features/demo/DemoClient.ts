/**
 * In-memory API adapter for Demo mode (AGENT_BUILD_SPEC.md §14). Used with the real screens/forms —
 * nothing about the UI knows it is talking to this instead of `SpliterClient` over the network. State
 * lives only in module-level variables; it is lost on reload, never written to IndexedDB, never sent
 * anywhere, and excluded from Home totals/backup because its `backendId` is never a real signed-in
 * backend session the user created.
 */
import { SpliterClient, SpliterError } from '@/api/client';
import type { AllActions, Bill, Snapshot, Txn } from '@/api/spliter-api';
import { balances, suggestions } from '@/core/money';
import { nextDue } from '@/core/bills';
import {
  DEMO_BACKEND_ID, DEMO_GROUP_ID, DEMO_LEDGER_ID, DEMO_USER_ID,
  demoBillPayments, demoBills, demoBudgets, demoGroup, demoHomeGroup, demoLedgerTxns,
  demoMembers, demoTxns, nextDemoLedgerId, nextDemoTxnId,
} from './data';

const notAvailable = () => { throw new SpliterError('Not available in demo mode.', 'VALIDATION'); };

function snapshotFor(groupId: string): Snapshot {
  const isLedger = groupId === DEMO_LEDGER_ID;
  const txns: Txn[] = isLedger ? demoLedgerTxns : demoTxns;
  const members = isLedger
    ? [{ userId: 'self', name: 'You', status: 'Active' as const, role: 'Admin' as const, placeholder: false }]
    : demoMembers;
  const bal = balances(
    members.map((m) => ({ userId: m.userId, name: m.name, active: m.status === 'Active' })),
    txns.filter((t) => t.kind !== 'PAYMENT' || true).map((t) => ({ paidBy: t.paidBy, amountPaise: t.amountPaise, splitAmong: t.splitAmong, splitType: t.splitType, splitValues: t.splitValues })),
  );
  return {
    group: isLedger
      ? { groupId: DEMO_LEDGER_ID, name: 'Ledger', cycleType: 'MONTHLY', settlementDay: 1, cycleStart: '2026-01-01', cycleNo: 1, isAdmin: true, scriptVersion: 9, locked: false, role: 'Admin', kind: 'PERSONAL', managersInvite: false, canInvite: false }
      : { ...demoGroup },
    me: { userId: isLedger ? 'self' : DEMO_USER_ID, role: 'Admin' },
    members,
    transactions: [...txns].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    balances: bal.map((b) => ({ userId: b.userId, name: b.name, totalPaidPaise: b.paidPaise, totalSharePaise: b.sharePaise, balancePaise: b.balancePaise, totalPaid: b.paidPaise / 100, totalShare: b.sharePaise / 100, finalBalance: b.balancePaise / 100 })),
    suggestions: isLedger ? [] : suggestions(bal),
    categories: isLedger ? undefined : undefined,
  };
}

/**
 * Overrides every call with an in-memory handler. Unimplemented actions throw a clearly-labelled demo
 * `VALIDATION` error rather than silently pretending to succeed (AGENT_BUILD_SPEC.md §14: no real
 * invitations/mail or PWA account writes happen from here).
 */
export class DemoClient extends SpliterClient {
  constructor() { super(`demo://${DEMO_BACKEND_ID}`, 'demo-session'); }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async call<K extends keyof AllActions>(action: K, params: any = {}): Promise<AllActions[K][1]> {
    await new Promise((r) => setTimeout(r, 120)); // feels like a network round trip without needing one
    const groupId: string = params.groupId ?? DEMO_GROUP_ID;
    switch (action as string) {
      case 'home':
        return {
          account: { accountId: DEMO_USER_ID, email: 'demo@example.com', displayName: 'You', avatar: '🙂', color: '#6366f1', prefs: {} },
          groups: [demoHomeGroup()],
          invitations: [],
          billsDue: demoBills.filter((b) => b.active && b.dueDate <= new Date().toISOString().slice(0, 10)).length,
        } satisfies AllActions['home'][1] as AllActions[K][1];

      case 'snapshot':
        return snapshotFor(groupId) as AllActions[K][1];

      case 'addExpense': {
        const isLedger = groupId === DEMO_LEDGER_ID;
        const list = isLedger ? demoLedgerTxns : demoTxns;
        const id = isLedger ? nextDemoLedgerId() : nextDemoTxnId();
        list.unshift({
          id, date: params.date, item: params.item, amount: params.amount, amountPaise: Math.round(params.amount * 100),
          paidBy: params.paidBy, splitAmong: params.splitAmong, splitType: params.splitType ?? 'EQUAL', splitValues: params.splitValues ?? {},
          kind: 'EXPENSE', category: params.category, entryType: params.entryType,
          paymentMode: params.paymentMode ?? 'MANUAL', paymentApp: params.paymentApp ?? 'CASH', paymentAppName: params.paymentAppName ?? '',
          paymentRef: params.paymentRef ?? '', payee: params.payee ?? '', entrySource: params.entrySource ?? 'MANUAL_ENTRY',
          verified: true, createdBy: isLedger ? 'self' : DEMO_USER_ID, edited: false,
        });
        return { transactionId: id } as AllActions[K][1];
      }

      case 'updateExpense': {
        const list = groupId === DEMO_LEDGER_ID ? demoLedgerTxns : demoTxns;
        const t = list.find((x) => x.id === params.transactionId);
        if (!t) throw new SpliterError('Not found', 'NOT_FOUND');
        Object.assign(t, { ...params, amountPaise: Math.round(params.amount * 100), edited: true });
        return { transactionId: t.id } as AllActions[K][1];
      }

      case 'deleteExpense': {
        const list = groupId === DEMO_LEDGER_ID ? demoLedgerTxns : demoTxns;
        const i = list.findIndex((x) => x.id === params.transactionId);
        if (i >= 0) list.splice(i, 1);
        return { deleted: params.transactionId } as AllActions[K][1];
      }

      case 'recordPayment': {
        const id = nextDemoTxnId();
        demoTxns.unshift({
          id, date: params.date, item: 'Settle up', amount: params.amount, amountPaise: Math.round(params.amount * 100),
          paidBy: params.from, splitAmong: [params.to], splitType: 'EQUAL', splitValues: {}, kind: 'PAYMENT',
          paymentMode: params.paymentMode ?? 'MANUAL', paymentApp: 'OTHER_UPI', paymentAppName: '', paymentRef: params.paymentRef ?? '',
          payee: '', entrySource: 'MANUAL_ENTRY', verified: true, createdBy: DEMO_USER_ID, edited: false,
        });
        return { transactionId: id } as AllActions[K][1];
      }

      case 'setLock':
        Object.assign(demoGroup, { locked: params.locked });
        return { ...demoGroup } as AllActions[K][1];

      case 'updateSettlement':
        Object.assign(demoGroup, { cycleType: params.cycleType, settlementDay: params.settlementDay });
        return { ...demoGroup } as AllActions[K][1];

      case 'setGroupSettings':
        Object.assign(demoGroup, { managersInvite: params.managersInvite ?? demoGroup.managersInvite });
        return { ...demoGroup } as AllActions[K][1];

      case 'closeCycle':
        if (params.pin !== '1234') throw new SpliterError('Wrong PIN. Try 1234 in demo mode.', 'BAD_PIN');
        demoTxns.length = 0;
        Object.assign(demoGroup, { cycleNo: demoGroup.cycleNo + 1, cycleStart: new Date().toISOString().slice(0, 10) });
        return { archived: 1, nextCycleNo: demoGroup.cycleNo } as AllActions[K][1];

      case 'renameMember': {
        const m = demoMembers.find((x) => x.userId === (params.targetUserId ?? DEMO_USER_ID));
        if (m) m.name = params.name;
        return { userId: m?.userId ?? DEMO_USER_ID, name: params.name } as AllActions[K][1];
      }

      case 'setRole': {
        const m = demoMembers.find((x) => x.userId === params.targetUserId);
        if (m) m.role = params.role;
        return { userId: params.targetUserId, role: params.role } as AllActions[K][1];
      }

      case 'removeUser': {
        const m = demoMembers.find((x) => x.userId === params.targetUserId);
        if (m) m.status = 'Inactive';
        return true as AllActions[K][1];
      }

      case 'addUser': {
        const userId = `demo-p${Date.now()}`;
        demoMembers.push({ userId, name: params.name, status: 'Active', role: 'Member', placeholder: true });
        return { userId } as AllActions[K][1];
      }

      case 'setSubAmount':
        return { userId: params.targetUserId, amountPaise: params.amountPaise } as AllActions[K][1];

      case 'leaveGroup':
        return notAvailable();

      case 'listBudgets':
        return demoBudgets as AllActions[K][1];

      case 'saveBudget': {
        const i = demoBudgets.findIndex((b) => b.category === params.category);
        if (i >= 0) demoBudgets[i] = { category: params.category, monthlyPaise: params.monthlyPaise };
        else demoBudgets.push({ category: params.category, monthlyPaise: params.monthlyPaise });
        return { category: params.category, monthlyPaise: params.monthlyPaise } as AllActions[K][1];
      }

      case 'listBills':
        return { bills: demoBills, payments: demoBillPayments } as AllActions[K][1];

      case 'saveBill': {
        const billId = params.billId ?? `demo-b${Date.now()}`;
        const i = demoBills.findIndex((b) => b.billId === billId);
        const bill: Bill = {
          billId, name: params.name, category: params.category ?? 'Other', amountPaise: params.amountPaise ?? 0,
          amountVaries: !!params.amountVaries, repeat: params.repeat ?? 'MONTHLY', interval: params.interval ?? 1,
          dueDate: params.dueDate, remindTime: '09:00', remindBeforeDays: params.remindBeforeDays ?? [1],
          defaultSpace: params.defaultSpace ?? DEMO_LEDGER_ID, notes: params.notes ?? '', active: params.active ?? true,
          anchor: Number(params.dueDate.slice(8, 10)),
        };
        if (i >= 0) demoBills[i] = bill; else demoBills.push(bill);
        return { billId } as AllActions[K][1];
      }

      case 'deleteBill': {
        const i = demoBills.findIndex((b) => b.billId === params.billId);
        if (i >= 0) demoBills.splice(i, 1);
        return { deleted: true } as AllActions[K][1];
      }

      case 'skipBill':
      case 'markBillPaid': {
        const bill = demoBills.find((b) => b.billId === params.billId);
        if (!bill) throw new SpliterError('Not found', 'NOT_FOUND');
        demoBillPayments.push({
          paymentId: `demo-bp${Date.now()}`, billId: bill.billId, dueDate: params.dueDate, paidAt: new Date().toISOString(),
          amountPaise: params.amountPaise ?? bill.amountPaise, status: action === 'skipBill' ? 'SKIPPED' : 'PAID',
          spaceKind: params.spaceKind ?? 'PERSONAL', spaceGroupId: params.groupId ?? DEMO_LEDGER_ID, txnId: params.txnId ?? '',
        });
        const next = nextDue(bill.repeat, bill.interval, bill.dueDate, bill.anchor);
        if (next) bill.dueDate = next; else bill.active = false;
        return { nextDue: next ?? undefined, completed: true } as AllActions[K][1];
      }

      case 'listSessions':
        return [{ sessionId: 'demo-session', device: 'This browser (demo)', platform: 'WEB', createdAt: new Date().toISOString(), lastUsedAt: new Date().toISOString(), current: true }] as AllActions[K][1];

      case 'exportMyData':
        return {
          exportedAt: new Date().toISOString(),
          account: { email: 'demo@example.com', displayName: 'You', createdAt: new Date().toISOString(), avatar: '🙂', prefs: {} },
          memberships: [{ groupId: DEMO_GROUP_ID, groupName: demoGroup.name, role: 'Admin', status: 'Active', name: 'You' }],
          expenses: demoTxns, bills: demoBills,
        } as AllActions[K][1];

      case 'logoutAll':
      case 'revokeSession':
      case 'logout':
        return { loggedOut: true } as AllActions[K][1];

      case 'respondInvitation':
        return notAvailable();

      case 'listInvites':
        return [] as AllActions[K][1];

      case 'listPeople':
        return [] as AllActions[K][1];

      default:
        return notAvailable();
    }
  }
}

export const demoClient = new DemoClient();
