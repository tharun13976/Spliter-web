/**
 * IndexedDB wrapper for structured persistence (AGENT_BUILD_SPEC.md §3.2).
 *
 * Holds: backend sessions, last-good home/snapshot responses, selected space and last
 * Add destination, parsed payment-message fields and marks, local theme/consent cache,
 * and small bill/outbox metadata needed to finish `markBillPaid` after a successful
 * expense write. Treat this as browser-readable storage, never as encrypted storage.
 */
export type StoreName = 'sessions' | 'cache' | 'spaces' | 'messages' | 'meta' | 'billOutbox';

const DB_NAME = 'spliter';
const DB_VERSION = 1;
const STORES: StoreName[] = ['sessions', 'cache', 'spaces', 'messages', 'meta', 'billOutbox'];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
const getDb = () => (dbPromise ??= openDb());

function runTx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return getDb().then(db => new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result: T | undefined;
    const req = fn(s);
    if (req) req.onsuccess = () => { result = req.result; };
    t.oncomplete = () => resolve(result as T);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export async function dbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  try { return await runTx<T>(store, 'readonly', s => s.get(key) as IDBRequest<T>); } catch { return undefined; }
}
export async function dbSet(store: StoreName, key: string, value: unknown): Promise<void> {
  try { await runTx(store, 'readwrite', s => { s.put(value, key); }); } catch { /* best-effort cache */ }
}
export async function dbDelete(store: StoreName, key: string): Promise<void> {
  try { await runTx(store, 'readwrite', s => { s.delete(key); }); } catch { /* best-effort cache */ }
}
export async function dbGetAll<T>(store: StoreName): Promise<T[]> {
  try { return await runTx<T[]>(store, 'readonly', s => s.getAll() as unknown as IDBRequest<T[]>); } catch { return []; }
}
export async function dbGetAllKeys(store: StoreName): Promise<string[]> {
  try { return await runTx<string[]>(store, 'readonly', s => s.getAllKeys() as unknown as IDBRequest<string[]>); } catch { return []; }
}

/** "Clear this browser" (AGENT_BUILD_SPEC.md §13.2): deletes every local app-data store. */
export async function dbClearAll(): Promise<void> {
  const db = await getDb();
  await Promise.all(STORES.map(name => new Promise<void>((resolve, reject) => {
    const t = db.transaction(name, 'readwrite');
    t.objectStore(name).clear();
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  })));
}

/** Clear only Spliter-owned browser storage, leaving unrelated origin data untouched. */
export async function clearSpliterLocalData(): Promise<void> {
  const failures: unknown[] = [];
  try { await dbClearAll(); } catch (error) { failures.push(error); }

  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('spliter.')) localStorage.removeItem(key);
      }
    }
  } catch (error) { failures.push(error); }

  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith('spliter-')).map(name => caches.delete(name)));
    } catch (error) { failures.push(error); }
  }

  if (failures.length > 0) throw new Error('Some Spliter browser storage could not be cleared');
}

/** Cached remote reply with an "Updated X ago" timestamp (AGENT_BUILD_SPEC.md §3.3). */
export interface CachedEntry<T> { data: T; updatedAt: number }
export const cacheKeyHome = (backendId: string) => `home:${backendId}`;
export const cacheKeySnapshot = (backendId: string, groupId: string) => `snapshot:${backendId}:${groupId}`;

export async function getCached<T>(key: string): Promise<CachedEntry<T> | undefined> {
  return dbGet<CachedEntry<T>>('cache', key);
}
export async function setCached<T>(key: string, data: T): Promise<void> {
  await dbSet('cache', key, { data, updatedAt: Date.now() } satisfies CachedEntry<T>);
}

/** Message cache cap per AGENT_BUILD_SPEC.md §10.2: 300 items / 90 days. */
export async function pruneMessages(maxItems = 300, maxDays = 90): Promise<void> {
  const all = await dbGetAll<{ id: string; createdAt: number }>('messages');
  const cutoff = Date.now() - maxDays * 86_400_000;
  const kept = [...all].filter(m => m.createdAt >= cutoff).sort((a, b) => b.createdAt - a.createdAt).slice(0, maxItems);
  const keepIds = new Set(kept.map(m => m.id));
  await Promise.all(all.filter(m => !keepIds.has(m.id)).map(m => dbDelete('messages', m.id)));
}
