import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { SpliterClient, SpliterError } from '@/api/client';

type MockReply = { ok: boolean; data?: Record<string, unknown>; code?: string; error?: string };
type MockBackend = {
  call: (request: Record<string, unknown>) => MockReply;
  get: () => { data: { version: number; apiVersion: number; accounts: boolean; identity: string; mode: string } };
};
type HarnessExports = {
  build: (preset?: unknown, options?: { url?: string }) => MockBackend;
  codeFor: (backend: MockBackend, email: string) => string | null;
};

const harnessPath = resolve(process.cwd(), 'needed/backend/test/harness.js');
const harnessModule: { exports: HarnessExports } = { exports: {} as HarnessExports };
runInNewContext(readFileSync(harnessPath, 'utf8'), {
  require: createRequire(import.meta.url),
  module: harnessModule,
  exports: harnessModule.exports,
  __dirname: resolve(process.cwd(), 'needed/backend/test'),
  console,
});
const { build, codeFor } = harnessModule.exports;

const mockUrl = 'http://localhost:8787/exec';
function clientFor(backend: MockBackend, session: string | null = null, onSessionEnded?: () => void): SpliterClient {
  const fetchImpl: typeof fetch = async (_input, init) => {
    const reply = init?.method === 'POST'
      ? backend.call(JSON.parse(String(init.body)) as Record<string, unknown>)
      : backend.get();
    return { ok: true, json: async () => reply } as Response;
  };
  return new SpliterClient(mockUrl, session, { fetchImpl, onSessionEnded });
}

async function signUp(backend: MockBackend, email: string, password: string, displayName: string): Promise<SpliterClient> {
  const client = clientFor(backend);
  await client.startSignUp(email);
  const code = codeFor(backend, email);
  if (!code) throw new Error(`No email code for ${email}`);
  await client.finishSignUp(email, code, password, displayName);
  return client;
}

describe('SpliterClient against the Apps Script mock harness', () => {
  it('signs up, creates a group, invites and joins, splits, records a payment, and closes the cycle', async () => {
    const backend = build(undefined, { url: mockUrl });
    const adminEmail = 'admin@example.org';
    const memberEmail = 'member@example.org';
    const admin = await signUp(backend, adminEmail, 'correct horse battery', 'Asha');
    const member = await signUp(backend, memberEmail, 'correct horse battery', 'Bala');
    const group = await admin.call('createGroup', { groupName: 'Mock trip', pin: '1234', cycleType: 'TRIP' });
    const invitation = await admin.inviteByEmail(group.groupId, [memberEmail]);
    const inviteCode = invitation.results[0].code;
    expect(invitation.results[0].status).toBe('SENT');
    const joined = await member.joinGroup(inviteCode!);
    expect(joined.groupId).toBe(group.groupId);

    const snapshot = await admin.call('snapshot', { groupId: group.groupId });
    const memberId = snapshot.members.find((row) => row.name === 'Bala')!.userId;
    await admin.call('addExpense', {
      groupId: group.groupId, date: '2026-12-04', item: 'Dinner', amount: 90,
      paidBy: group.userId, splitAmong: [group.userId, memberId], splitType: 'EXACT',
      splitValues: { [group.userId]: 6000, [memberId]: 3000 },
    });
    await member.call('recordPayment', {
      groupId: group.groupId, from: memberId, to: group.userId, amount: 10, date: '2026-12-04',
    });
    const beforeClose = await admin.call('snapshot', { groupId: group.groupId });
    expect(beforeClose.transactions).toHaveLength(2);
    expect(beforeClose.group.locked).toBe(false);
    await admin.call('closeCycle', { groupId: group.groupId, pin: '1234' });
    const afterClose = await admin.call('snapshot', { groupId: group.groupId });
    expect(afterClose.transactions).toHaveLength(0);
    expect(afterClose.group.cycleNo).toBeGreaterThan(beforeClose.group.cycleNo);
    await expect(admin.call('createGroup', { groupName: 'Personal', kind: 'PERSONAL' })).rejects.toMatchObject({ code: 'WRONG_SHEET_MODE' });
  });

  it('creates a PERSONAL Ledger, marks a bill paid once, and rejects SHARED/PERSONAL mixing', async () => {
    const backend = build(undefined, { url: mockUrl });
    const owner = await signUp(backend, 'owner@example.org', 'correct horse battery', 'Owner');
    const ledger = await owner.call('createGroup', { groupName: 'Ledger', kind: 'PERSONAL' });
    expect((await owner.ping()).mode).toBe('PERSONAL');

    const bill = await owner.call('saveBill', {
      name: 'Wi-Fi', category: 'Internet & phone', amountPaise: 1200, amountVaries: false,
      repeat: 'MONTHLY', interval: 1, dueDate: '2026-12-04', remindMinutes: 540,
      remindBeforeDays: [1], defaultSpace: ledger.groupId, notes: '', active: true,
    });
    await owner.call('markBillPaid', {
      billId: bill.billId, dueDate: '2026-12-04', amountPaise: 1200,
      spaceKind: 'PERSONAL', groupId: ledger.groupId, paidOn: '2026-12-04',
    });
    const billState = await owner.call('listBills', {});
    expect(billState.payments).toHaveLength(1);
    const ledgerSnapshot = await owner.call('snapshot', { groupId: ledger.groupId });
    expect(ledgerSnapshot.transactions.filter((txn) => txn.kind === 'EXPENSE')).toHaveLength(1);

    await expect(owner.call('createGroup', { groupName: 'Shared', pin: '1234' })).rejects.toMatchObject({ code: 'WRONG_SHEET_MODE' });
    const another = clientFor(backend);
    await another.startSignUp('other@example.org');
    const code = codeFor(backend, 'other@example.org')!;
    await expect(another.finishSignUp('other@example.org', code, 'correct horse battery', 'Other'))
      .rejects.toMatchObject({ code: 'PERSONAL_SHEET_TAKEN' });
  });

  it('resets a password and revokes existing sessions', async () => {
    const backend = build(undefined, { url: mockUrl });
    const email = 'reset@example.org';
    const first = await signUp(backend, email, 'correct horse battery', 'Asha');
    const second = clientFor(backend);
    await second.login(email, 'correct horse battery');
    await first.startReset(email);
    const code = codeFor(backend, email);
    if (!code) throw new Error(`No reset code for ${email}`);
    await first.finishReset(email, code, 'new safe password 29');

    await expect(second.call('home')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    await expect(first.call('home')).resolves.toMatchObject({ account: { email } });
    await expect(clientFor(backend).login(email, 'correct horse battery')).rejects.toBeInstanceOf(SpliterError);
    await expect(clientFor(backend).login(email, 'new safe password 29')).resolves.toMatchObject({ account: { email } });
  });
});
