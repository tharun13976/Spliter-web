/**
 * In-memory seed data for Demo mode (AGENT_BUILD_SPEC.md §14). One SHARED demo group with mixed split
 * types, an online payment with a reference, a recorded settlement, and a role/Sub example; one PERSONAL
 * Ledger with a few months of income/expense and a bill. All state is mutable in-process only and is
 * discarded on exit/reload — there is no persistence, network call, or real account anywhere in here.
 */
import type { Bill, BillPayment, BillRepeat, GroupInfo, HomeGroup, Member, Txn } from '@/api/spliter-api';

export const DEMO_BACKEND_ID = 'demo';
export const DEMO_GROUP_ID = 'demo-group';
export const DEMO_LEDGER_ID = 'demo-ledger';
export const DEMO_USER_ID = 'demo-you';

const today = () => new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => { const d = new Date(today()); d.setDate(d.getDate() - n); return iso(d); };

export type DemoMember = Member;

export const demoMembers: DemoMember[] = [
  { userId: DEMO_USER_ID, name: 'You', status: 'Active', role: 'Admin', placeholder: false, avatar: '🙂', color: '#6366f1' },
  { userId: 'demo-priya', name: 'Priya', status: 'Active', role: 'Manager', placeholder: false, avatar: '👩', color: '#14b8a6' },
  { userId: 'demo-rahul', name: 'Rahul', status: 'Active', role: 'Member', placeholder: false, avatar: '🧑', color: '#f43f5e' },
  { userId: 'demo-sam', name: 'Sam', status: 'Active', role: 'Member', placeholder: false, avatar: '🧑‍🦰', color: '#f59e0b' },
  { userId: 'demo-driver', name: 'Driver (sub)', status: 'Active', role: 'Sub', placeholder: true, avatar: '🚗', color: '#64748b' },
];

export const demoGroup: GroupInfo = {
  groupId: DEMO_GROUP_ID, name: 'Goa trip (demo)', cycleType: 'TRIP', settlementDay: null,
  cycleStart: daysAgo(10), cycleNo: 1, isAdmin: true, scriptVersion: 9, locked: false,
  role: 'Admin', kind: 'GROUP', managersInvite: true, canInvite: true,
};

export const demoTxns: Txn[] = [
  {
    id: 'demo-t1', date: daysAgo(9), item: 'Flights', amount: 24000, amountPaise: 2_400_000,
    paidBy: DEMO_USER_ID, splitAmong: [DEMO_USER_ID, 'demo-priya', 'demo-rahul', 'demo-sam'],
    splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE',
    paymentMode: 'ONLINE', paymentApp: 'GPAY', paymentAppName: '', paymentRef: 'UTR1234500091', payee: 'IndiGo',
    entrySource: 'MANUAL_ENTRY', verified: true, createdBy: DEMO_USER_ID, edited: false,
  },
  {
    id: 'demo-t2', date: daysAgo(8), item: 'Resort (3 nights)', amount: 18000, amountPaise: 1_800_000,
    paidBy: 'demo-priya', splitAmong: [DEMO_USER_ID, 'demo-priya', 'demo-rahul', 'demo-sam'],
    splitType: 'EXACT', splitValues: { [DEMO_USER_ID]: 450_000, 'demo-priya': 450_000, 'demo-rahul': 450_000, 'demo-sam': 450_000 },
    kind: 'EXPENSE', paymentMode: 'ONLINE', paymentApp: 'OTHER_UPI', paymentAppName: '', paymentRef: '', payee: 'Beach Resort',
    entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'demo-priya', edited: false,
  },
  {
    id: 'demo-t3', date: daysAgo(6), item: 'Scooter rental + driver', amount: 4000, amountPaise: 400_000,
    paidBy: 'demo-rahul', splitAmong: [DEMO_USER_ID, 'demo-priya', 'demo-rahul', 'demo-sam', 'demo-driver'],
    splitType: 'SHARES', splitValues: { [DEMO_USER_ID]: 1, 'demo-priya': 1, 'demo-rahul': 1, 'demo-sam': 1, 'demo-driver': 1 },
    kind: 'EXPENSE', paymentMode: 'MANUAL', paymentApp: 'CASH', paymentAppName: '', paymentRef: '', payee: '',
    entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'demo-rahul', edited: false,
  },
  {
    id: 'demo-t4', date: daysAgo(5), item: 'Dinner at the shack', amount: 3200, amountPaise: 320_000,
    paidBy: 'demo-sam', splitAmong: [DEMO_USER_ID, 'demo-priya', 'demo-rahul', 'demo-sam'],
    splitType: 'PERCENT', splitValues: { [DEMO_USER_ID]: 2500, 'demo-priya': 2500, 'demo-rahul': 2500, 'demo-sam': 2500 },
    kind: 'EXPENSE', paymentMode: 'ONLINE', paymentApp: 'PHONEPE', paymentAppName: '', paymentRef: 'UTR9900211', payee: 'Shack 21',
    entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'demo-sam', edited: false,
  },
  {
    id: 'demo-t5', date: daysAgo(2), item: 'Settle up', amount: 2000, amountPaise: 200_000,
    paidBy: 'demo-rahul', splitAmong: [DEMO_USER_ID],
    splitType: 'EQUAL', splitValues: {}, kind: 'PAYMENT',
    paymentMode: 'ONLINE', paymentApp: 'GPAY', paymentAppName: '', paymentRef: 'UTR555001', payee: '',
    entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'demo-rahul', edited: false,
  },
];

let demoNextTxnId = 6;
export const nextDemoTxnId = () => `demo-t${demoNextTxnId++}`;

export const demoLedgerTxns: Txn[] = [
  { id: 'demo-l1', date: daysAgo(20), item: 'Salary', amount: 65000, amountPaise: 6_500_000, paidBy: 'self', splitAmong: ['self'], splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE', category: 'Salary', entryType: 'Income', paymentMode: 'ONLINE', paymentApp: 'BANK_APP', paymentAppName: '', paymentRef: '', payee: '', entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'self', edited: false },
  { id: 'demo-l2', date: daysAgo(18), item: 'Groceries', amount: 3200, amountPaise: 320_000, paidBy: 'self', splitAmong: ['self'], splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE', category: 'Groceries', entryType: 'Expense', paymentMode: 'ONLINE', paymentApp: 'GPAY', paymentAppName: '', paymentRef: '', payee: 'BigBasket', entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'self', edited: false },
  { id: 'demo-l3', date: daysAgo(14), item: 'Electricity bill', amount: 1800, amountPaise: 180_000, paidBy: 'self', splitAmong: ['self'], splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE', category: 'Electricity', entryType: 'Expense', paymentMode: 'ONLINE', paymentApp: 'OTHER_UPI', paymentAppName: '', paymentRef: '', payee: 'BESCOM', entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'self', edited: false },
  { id: 'demo-l4', date: daysAgo(3), item: 'Movie night', amount: 900, amountPaise: 90_000, paidBy: 'self', splitAmong: ['self'], splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE', category: 'Entertainment', entryType: 'Expense', paymentMode: 'ONLINE', paymentApp: 'GPAY', paymentAppName: '', paymentRef: '', payee: 'PVR', entrySource: 'MANUAL_ENTRY', verified: true, createdBy: 'self', edited: false },
];

let demoNextLedgerId = 5;
export const nextDemoLedgerId = () => `demo-l${demoNextLedgerId++}`;

export const demoBudgets: { category: string; monthlyPaise: number }[] = [
  { category: 'Groceries', monthlyPaise: 800_000 },
  { category: 'Entertainment', monthlyPaise: 150_000 },
];

export const demoBills: Bill[] = [
  { billId: 'demo-b1', name: 'Wi-Fi', category: 'Internet & phone', amountPaise: 99_900, amountVaries: false, repeat: 'MONTHLY' as BillRepeat, interval: 1, dueDate: iso(new Date(today().getFullYear(), today().getMonth(), 28)), remindTime: '09:00', remindBeforeDays: [1], defaultSpace: DEMO_LEDGER_ID, notes: '', active: true, anchor: 28 },
  { billId: 'demo-b2', name: 'Electricity', category: 'Electricity', amountPaise: 0, amountVaries: true, repeat: 'MONTHLY' as BillRepeat, interval: 1, dueDate: iso(new Date(today().getFullYear(), today().getMonth(), 5)), remindTime: '09:00', remindBeforeDays: [2], defaultSpace: DEMO_LEDGER_ID, notes: '', active: true, anchor: 5 },
];

export const demoBillPayments: BillPayment[] = [];

export const demoHomeGroup = (): HomeGroup => ({
  ...demoGroup,
  userId: DEMO_USER_ID, role: 'Admin',
  spentPaise: demoTxns.filter((t) => t.kind === 'EXPENSE').reduce((s, t) => s + t.amountPaise, 0),
  expenseCount: demoTxns.filter((t) => t.kind === 'EXPENSE').length,
  activeMembers: demoMembers.filter((m) => m.status === 'Active').length,
  myBalancePaise: 0, // recomputed by balances helper when needed; Home shows it informationally only
});

const initialDemoMembers = demoMembers.map((member) => ({ ...member }));
const initialDemoGroup = { ...demoGroup };
const copyTxn = (txn: Txn): Txn => ({ ...txn, splitAmong: [...txn.splitAmong], splitValues: { ...txn.splitValues } });
const initialDemoTxns = demoTxns.map(copyTxn);
const initialDemoLedgerTxns = demoLedgerTxns.map(copyTxn);
const initialDemoBudgets = demoBudgets.map((budget) => ({ ...budget }));
const initialDemoBills = demoBills.map((bill) => ({ ...bill, remindBeforeDays: [...bill.remindBeforeDays] }));

export function resetDemoData(): void {
  demoMembers.splice(0, demoMembers.length, ...initialDemoMembers.map((member) => ({ ...member })));
  Object.assign(demoGroup, initialDemoGroup);
  demoTxns.splice(0, demoTxns.length, ...initialDemoTxns.map(copyTxn));
  demoLedgerTxns.splice(0, demoLedgerTxns.length, ...initialDemoLedgerTxns.map(copyTxn));
  demoBudgets.splice(0, demoBudgets.length, ...initialDemoBudgets.map((budget) => ({ ...budget })));
  demoBills.splice(0, demoBills.length, ...initialDemoBills.map((bill) => ({ ...bill, remindBeforeDays: [...bill.remindBeforeDays] })));
  demoBillPayments.length = 0;
  demoNextTxnId = 6;
  demoNextLedgerId = 5;
}
