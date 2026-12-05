import type { Page } from '@playwright/test';

export const backendId = 'e2e-backend';
export const groupId = 'e2e-group';
export const scriptUrl = 'https://script.google.com/macros/s/E2E/exec';

const homeData = {
  account: { accountId: 'e2e-account', email: 'e2e@example.org', displayName: 'E2E User', avatar: '', color: '', prefs: {} },
  groups: [{
    groupId, name: 'E2E House', cycleType: 'MONTHLY', settlementDay: 1, cycleStart: '2026-12-01', cycleNo: 1,
    isAdmin: true, scriptVersion: 9, locked: false, role: 'Admin', kind: 'GROUP', managersInvite: false,
    canInvite: true, userId: 'e2e-user', spentPaise: 0, expenseCount: 0, activeMembers: 2, myBalancePaise: 0,
  }],
  invitations: [],
  billsDue: 0,
};

const snapshotData = {
  group: {
    groupId, name: 'E2E House', cycleType: 'MONTHLY', settlementDay: 1, cycleStart: '2026-12-01', cycleNo: 1,
    isAdmin: true, scriptVersion: 9, locked: false, role: 'Admin', kind: 'GROUP', managersInvite: false, canInvite: true,
  },
  me: { userId: 'e2e-user', role: 'Admin' },
  members: [
    { userId: 'e2e-user', name: 'E2E User', status: 'Active', role: 'Admin', placeholder: false },
    { userId: 'other-user', name: 'Other User', status: 'Active', role: 'Member', placeholder: false },
  ],
  transactions: [],
  balances: [
    { userId: 'e2e-user', name: 'E2E User', totalPaidPaise: 0, totalSharePaise: 0, balancePaise: 0, totalPaid: 0, totalShare: 0, finalBalance: 0 },
    { userId: 'other-user', name: 'Other User', totalPaidPaise: 0, totalSharePaise: 0, balancePaise: 0, totalPaid: 0, totalShare: 0, finalBalance: 0 },
  ],
  suggestions: [],
};

export async function installApiMock(page: Page) {
  await page.addInitScript(({ endpoint, home, snapshot }) => {
    const stateKey = 'spliter.e2eApiOffline';
    let apiOnline = sessionStorage.getItem(stateKey) !== 'true';
    const originalFetch = window.fetch.bind(window);
    (window as Window & { __setSpliterApiOnline?: (online: boolean) => void }).__setSpliterApiOnline = (online) => {
      apiOnline = online;
      sessionStorage.setItem(stateKey, String(!online));
    };
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (requestUrl !== endpoint) return originalFetch(input, init);
      if (!apiOnline) throw new TypeError('Failed to fetch');
      const request = JSON.parse(String(init?.body ?? '{}')) as { action?: string };
      const data = request.action === 'snapshot' ? snapshot : home;
      return new Response(JSON.stringify({ ok: true, data, apiVersion: 1, scriptVersion: 9 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof window.fetch;
  }, { endpoint: scriptUrl, home: homeData, snapshot: snapshotData });

  return async (online: boolean) => {
    await page.evaluate((value) => {
      (window as Window & { __setSpliterApiOnline?: (next: boolean) => void }).__setSpliterApiOnline?.(value);
    }, online);
  };
}

export async function seedSignedInSession(page: Page) {
  await page.goto('/welcome');
  await page.evaluate(async ({ id, url, targetGroupId }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('spliter', 1);
      request.onupgradeneeded = () => {
        const stores = ['sessions', 'cache', 'spaces', 'messages', 'meta', 'billOutbox'];
        for (const store of stores) {
          if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const session = {
      backendId: id,
      scriptUrl: url,
      email: 'e2e@example.org',
      salt: '00'.repeat(16),
      sessionToken: 'e2e-session-token',
      account: { accountId: 'e2e-account', email: 'e2e@example.org', displayName: 'E2E User', avatar: '', color: '', prefs: {} },
      memberships: [{ userId: 'e2e-user', groupId: targetGroupId, groupName: 'E2E House', role: 'Admin', isAdmin: true, kind: 'GROUP' }],
    };
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(['sessions', 'meta'], 'readwrite');
      transaction.objectStore('sessions').put(session, id);
      transaction.objectStore('meta').put(id, 'currentBackendId');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, { id: backendId, url: scriptUrl, targetGroupId: groupId });
  await page.reload();
}
