import type { AllActions, Authed } from './spliter-api.d.ts';
import type { SpliterClient } from './spliterClient.ts';

/** Actions the backend has but the shared type file doesn't list yet (see docs/FEATURES.md). */
interface Extra {
  createResetCode: [Authed & { action: 'createResetCode'; targetUserId: string }, { code: string; expiresAt: string; name: string }];
}
type Every = AllActions & Extra;
type Params<K extends keyof Every> = Omit<Every[K][0], 'action' | 'session'>;

/** The shared client is typed for the v7 actions only; this widens it to v7 + v8 (same runtime call). */
type WideClient = { call(action: string, params: object): Promise<unknown> };

/** Typed call without having to pass `session` (the client adds it). */
export const call = <K extends keyof Every>(c: SpliterClient, action: K, params: Params<K> = {} as Params<K>): Promise<Every[K][1]> =>
  (c as unknown as WideClient).call(action, params) as Promise<Every[K][1]>;

/** Same, for actions that act inside one group: adds `groupId`. */
export const callIn = <K extends keyof Every>(c: SpliterClient, groupId: string, action: K, params: Params<K> = {} as Params<K>): Promise<Every[K][1]> =>
  call(c, action, { ...(params as object), groupId } as unknown as Params<K>);
