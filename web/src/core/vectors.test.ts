import { describe, expect, it } from 'vitest';
import { hasVector } from './vectors';

const REQUIRED = ['roles', 'subshares', 'invitetoken', 'bills', 'messages', 'kdf', 'splits', 'balances', 'backup'];

describe('shared vectors (W0 gate)', () => {
  for (const name of REQUIRED) {
    it(`${name}.json is present`, () => {
      expect(hasVector(`${name}.json`)).toBe(true);
    });
  }
});
