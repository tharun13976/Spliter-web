import { describe, expect, it } from 'vitest';
import { vector } from './vectors';
import { can, type Perm, type Role } from './permissions';

interface Case { role: Role; action: Perm; managersInvite: boolean; allowed: boolean }

describe('roles.json', () => {
  const { cases } = vector<{ cases: Case[] }>('roles.json');
  it('has cases', () => expect(cases.length).toBe(136));
  for (const c of cases) {
    it(`${c.role} ${c.action} (managersInvite=${c.managersInvite})`, () => {
      expect(can(c.role, c.action, { managersInvite: c.managersInvite })).toBe(c.allowed);
    });
  }
});
