import { describe, expect, it } from 'vitest';
import accountsVector from '../../needed/docs/test-vectors/accounts.json';
import backupVector from '../../needed/docs/test-vectors/backup.json';
import balancesVector from '../../needed/docs/test-vectors/balances.json';
import billsVector from '../../needed/docs/test-vectors/bills.json';
import categoriesVector from '../../needed/docs/test-vectors/categories.json';
import emailsVector from '../../needed/docs/test-vectors/emails.json';
import inviteVector from '../../needed/docs/test-vectors/invitetoken.json';
import kdfVector from '../../needed/docs/test-vectors/kdf.json';
import messagesVector from '../../needed/docs/test-vectors/messages.json';
import rolesVector from '../../needed/docs/test-vectors/roles.json';
import splitsVector from '../../needed/docs/test-vectors/splits.json';
import subsharesVector from '../../needed/docs/test-vectors/subshares.json';
import type { BillRepeat, Role, SplitType } from '@/api/spliter-api';
import { encryptBackup, decryptBackup, type BackupFile } from '@/core/backup';
import { nextDue } from '@/core/bills';
import { CATEGORIES, INCOME_CATEGORIES } from '@/core/categories';
import { buildIcs } from '@/core/ics';
import { decodeToken, encodeToken, parseInvite } from '@/core/invite';
import { parseAny } from '@/core/messages';
import { afterRefund } from '@/core/moneyIn';
import { balances, shares, suggestions, type MemberLike, type TxnLike } from '@/core/money';
import { can, type Action } from '@/core/permissions';
import { emailKey, isValidEmail, normalizeEmail, passwordProblem, strength } from '@/core/rules';
import { previewSubshares } from '@/core/subshares';
import { pbkdf2Proof } from '@/api/client';

describe('shared email and account vectors', () => {
  it.each(emailsVector.cases)('$input', (vector) => {
    expect(isValidEmail(vector.input)).toBe(vector.valid);
    expect(normalizeEmail(vector.input)).toBe(vector.valid ? vector.email : vector.input.trim().toLowerCase());
    if (vector.valid) expect(emailKey(vector.input)).toBe(vector.key);
  });

  it.each(accountsVector.passwordCases)('$password', (vector) => {
    expect(passwordProblem(vector.password, vector.email)).toBe(vector.problem);
    expect(strength(vector.password, vector.email)).toBe(vector.strength);
  });

  it.each(accountsVector.commonPasswords)('rejects common password %s', (password) => {
    expect(passwordProblem(password, 'user@example.com')).not.toBeNull();
  });
});

describe('shared KDF vectors', () => {
  it.each(kdfVector.cases)('$name', async (vector) => {
    await expect(pbkdf2Proof(vector.password, vector.saltHex, vector.iterations)).resolves.toBe(vector.proofHex);
  });
});

describe('shared invitation token vectors', () => {
  it.each(inviteVector.valid)('$name', (vector) => {
    expect(encodeToken(vector.url, vector.code, vector.signIn)).toBe(vector.token);
    expect(decodeToken(vector.token)).toEqual({ url: vector.url, code: vector.code, signIn: vector.signIn });
  });

  it.each(inviteVector.invalid)('rejects $name', (vector) => {
    expect(decodeToken(vector.token)).toBeNull();
  });

  it('accepts lower-case tokens and extracts tokens or bare codes from invite text', () => {
    expect(decodeToken(inviteVector.lowercaseAccepted.token)).toEqual({
      url: inviteVector.lowercaseAccepted.url,
      code: inviteVector.lowercaseAccepted.code,
      signIn: false,
    });
    expect(parseInvite(`Invitation: ${inviteVector.valid[0].token}`)?.code).toBe('K7M2QX9P');
    expect(parseInvite('Join group with K7M2-QX9P')?.code).toBe('K7M2QX9P');
  });
});

describe('shared backup vector', () => {
  const vector = backupVector.cases[0];

  it('decrypts the SPLITER4 fixture and rejects legacy headers', async () => {
    await expect(decryptBackup(vector.text, backupVector.passphrase)).resolves.toEqual(vector.plain);
    for (const header of ['SPLITER1:', 'SPLITER2:', 'SPLITER3:']) {
      await expect(decryptBackup(`${header}anything`, backupVector.passphrase)).rejects.toThrow('Unsupported older backup');
    }
  });

  it('round-trips an encrypted SPLITER4 backup', async () => {
    const encrypted = await encryptBackup(vector.plain as BackupFile, backupVector.passphrase);
    await expect(decryptBackup(encrypted, backupVector.passphrase)).resolves.toEqual(vector.plain);
  });
});

describe('shared split and balance vectors', () => {
  it.each(splitsVector.cases)('$name', (vector) => {
    expect(shares(vector.total, vector.ids, vector.type as SplitType, vector.values as Record<string, number>)).toEqual(vector.expected);
  });

  it.each(balancesVector.scenarios)('$name', (scenario) => {
    const txns: TxnLike[] = scenario.txns.map((txn) => ({
      paidBy: txn.paidBy,
      amountPaise: txn.amountPaise,
      splitAmong: txn.splitAmong,
      splitType: txn.splitType as SplitType,
      splitValues: txn.splitValues as Record<string, number>,
    }));
    const memberRows = scenario.members as MemberLike[];
    expect(balances(memberRows, txns)).toEqual(scenario.expected.balances);
    expect(suggestions(balances(memberRows, txns))).toEqual(scenario.expected.suggestions);
  });
});

describe('shared sub-member vectors and invariant', () => {
  it.each(subsharesVector.scenarios)('$name', (scenario) => {
    const subIds = scenario.users.filter((user) => user.Role === 'Sub').map((user) => user.User_ID);
    const txns = scenario.txns.filter((txn) => txn.kind === 'EXPENSE').map((txn) => ({
      amountPaise: txn.amountPaise,
      splitAmong: txn.splitAmong,
      splitType: txn.splitType as SplitType,
      splitValues: txn.splitValues,
    }));
    const paymentShares = scenario.txns.filter((txn) => txn.kind === 'PAYMENT').reduce<Record<string, number>>((sharesByUser, txn) => {
      for (const id of txn.splitAmong) sharesByUser[id] = (sharesByUser[id] ?? 0) + txn.amountPaise;
      return sharesByUser;
    }, {});
    const result = previewSubshares(subIds, scenario.fixed as Record<string, number>, txns);
    expect(result.settlement).toEqual(scenario.expected.settlement);
    for (const expected of scenario.expected.balances) {
      expect((result.shareByUser[expected.userId] ?? 0) + (paymentShares[expected.userId] ?? 0)).toBe(expected.sharePaise);
      expect(result.fixedByUser[expected.userId] ?? 0).toBe(expected.fixedPaise);
    }
  });

  it('keeps 1,000 deterministic generated subshare allocations paise-exact', () => {
    let seed = 0x5eed1234;
    const random = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % max;
    };

    for (let testCase = 0; testCase < 1000; testCase++) {
      const regularIds = ['A', 'B', 'C', 'D'];
      const total = random(1_000_000) + 1;
      const values = Object.fromEntries(regularIds.map((id) => [id, random(10) + 1]));
      const fixed = { S1: random(total + 1), S2: random(total + 1) };
      const result = previewSubshares(['S1', 'S2'], fixed, [{
        amountPaise: total,
        splitAmong: regularIds,
        splitType: 'SHARES',
        splitValues: values,
      }]);
      const allocated = Object.values(result.shareByUser).reduce((sum, paise) => sum + paise, 0);
      expect(allocated, `allocation ${testCase}`).toBe(total);
      expect(result.settlement.subTotalPaise + result.settlement.poolPaise).toBe(total);
    }
  });
});

describe('shared role, bill, category, and payment-message vectors', () => {
  it.each(rolesVector.cases)('$role $action managersInvite=$managersInvite', (vector) => {
    expect(can(vector.role as Role, vector.action as Action, vector.managersInvite)).toBe(vector.allowed);
  });

  it.each(billsVector.cases)('$repeat $due', (vector) => {
    expect(nextDue(vector.repeat as BillRepeat, vector.interval, vector.due, Number(vector.anchor) || 0)).toBe(vector.next);
  });

  it('matches shared category order and income categories', () => {
    expect(CATEGORIES).toEqual(categoriesVector.categories);
    expect(INCOME_CATEGORIES).toEqual(categoriesVector.income);
  });

  it.each(messagesVector.cases)('$name', (vector) => {
    expect(parseAny(vector.body)).toMatchObject({
      direction: vector.direction,
      ...(vector.amountPaise === undefined ? {} : { amountPaise: vector.amountPaise }),
      ...(vector.counterparty === undefined ? {} : { counterparty: vector.counterparty }),
      ...(vector.ref === undefined ? {} : { ref: vector.ref }),
    });
  });
});

describe('calendar and refund edge cases', () => {
  it('uses RFC 5545 CRLF, escapes text, emits alarms, and folds UTF-8 lines', () => {
    const text = buildIcs([{
      billId: 'bill-1',
      name: `Rent; ${'A'.repeat(90)}`,
      notes: 'Pay, then\\confirm\nDone',
      dueDate: '2026-12-31',
      repeat: 'DAILY',
      interval: 2,
      remindBeforeDays: [1, 0],
    }]);
    expect(text).toContain('\r\nRRULE:FREQ=DAILY;INTERVAL=2\r\n');
    expect(text).toContain('SUMMARY:Rent\\;');
    expect(text).toContain('DESCRIPTION:Pay\\, then\\\\confirm\\nDone');
    expect(text).toContain('BEGIN:VALARM\r\n');
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it('refuses full refunds and exact refunds that erase a share', () => {
    const exact = { amountPaise: 100, splitType: 'EXACT' as const, splitAmong: ['A', 'B'], splitValues: { A: 1, B: 99 } };
    expect(afterRefund(exact, 100)).toBeNull();
    expect(afterRefund(exact, 99)).toBeNull();
  });
});
