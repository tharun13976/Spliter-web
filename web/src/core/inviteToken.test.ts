import { describe, expect, it } from 'vitest';
import { vector } from './vectors';
import { decodeInvite, encodeInvite, extractToken } from './inviteToken';

interface V {
  valid: { name: string; url: string; code: string; signIn: boolean; token: string }[];
  lowercaseAccepted: { token: string; url: string; code: string };
  invalid: { name: string; token: string }[];
}
const v = vector<V>('invitetoken.json');

describe('invitetoken.json', () => {
  for (const c of v.valid) {
    it(`encodes ${c.name}`, () => expect(encodeInvite(c.url, c.code, c.signIn)).toBe(c.token));
    it(`decodes ${c.name}`, () => expect(decodeInvite(c.token)).toEqual({ url: c.url, code: c.code, signIn: c.signIn }));
  }
  it('accepts lowercase', () => {
    const l = v.lowercaseAccepted;
    expect(decodeInvite(l.token)).toMatchObject({ url: l.url, code: l.code });
  });
  for (const c of v.invalid) it(`rejects ${c.name}`, () => expect(decodeInvite(c.token)).toBeNull());
  it('extracts from links', () => {
    const t = v.valid[0]!.token;
    expect(extractToken(`https://x.app/join#${t}`)).toBe(t);
    expect(extractToken(`spliter://join?t=${t}`)).toBe(t);
  });
});
