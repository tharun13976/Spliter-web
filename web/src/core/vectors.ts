import { existsSync, readFileSync } from 'node:fs';

/** Shared test vectors live in docs/test-vectors (Node/Vitest only, never bundled into the app). */
const dir = new URL('../../../docs/test-vectors/', import.meta.url);

export const hasVector = (name: string): boolean => existsSync(new URL(name, dir));

export function vector<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as T;
}
