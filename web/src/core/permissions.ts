/** Port of `can_()` from the script. The UI only hides things; the server still enforces. Tested with roles.json. */
export type Role = 'Admin' | 'Manager' | 'Member' | 'Sub';
export type Perm =
  | 'view' | 'add' | 'addWhenLocked' | 'editOwn' | 'editAny' | 'recordPaymentFor' | 'invite' | 'addPeople'
  | 'addPlaceholder' | 'seeScript' | 'setRole' | 'removeMember' | 'setSubAmount' | 'lock' | 'closeCycle'
  | 'transferAdmin' | 'profile';

const ALL: Role[] = ['Admin', 'Manager', 'Member', 'Sub'];
const PERMS: Record<Perm, Role[]> = {
  view: ALL, add: ALL, addWhenLocked: ['Admin', 'Manager'], editOwn: ALL, editAny: ['Admin', 'Manager'],
  recordPaymentFor: ['Admin', 'Manager'], invite: ['Admin'], addPeople: ['Admin'], addPlaceholder: ['Admin'],
  seeScript: ['Admin'], setRole: ['Admin'], removeMember: ['Admin'], setSubAmount: ['Admin'], lock: ['Admin'],
  closeCycle: ['Admin'], transferAdmin: ['Admin'], profile: ALL,
};

export function can(role: Role, action: Perm, group?: { managersInvite?: boolean }): boolean {
  const allowed = PERMS[action];
  if (!allowed) return false;
  if (allowed.includes(role)) return true;
  return role === 'Manager' && !!group?.managersInvite && (action === 'invite' || action === 'addPeople' || action === 'addPlaceholder');
}
