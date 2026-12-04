/**
 * Who can do what (AGENT_BUILD_SPEC.md §12.1). Server enforcement always wins — a stale client must
 * still show `FORBIDDEN` safely — but hiding actions the person can't use makes the UI honest.
 * `can()` mirrors docs/test-vectors/roles.json: Admin can do everything including while locked;
 * Manager can edit/delete any expense and add while locked, but only invites/adds people when the
 * group's `managersInvite` setting is on, and never touches roles/lock/close/transfer; Member and Sub
 * share the same ordinary access (view/add/edit-own/profile) and are blocked by the group lock.
 */
import type { Role, Txn } from '../api/spliter-api';

export type Action =
  | 'view' | 'add' | 'addWhenLocked' | 'editOwn' | 'editAny' | 'recordPaymentFor'
  | 'invite' | 'addPeople' | 'addPlaceholder' | 'seeScript' | 'setRole' | 'removeMember'
  | 'setSubAmount' | 'lock' | 'closeCycle' | 'transferAdmin' | 'profile';

const ADMIN_ACTIONS: Action[] = [
  'view', 'add', 'addWhenLocked', 'editOwn', 'editAny', 'recordPaymentFor', 'invite', 'addPeople',
  'addPlaceholder', 'seeScript', 'setRole', 'removeMember', 'setSubAmount', 'lock', 'closeCycle',
  'transferAdmin', 'profile',
];
const MANAGER_BASE: Action[] = ['view', 'add', 'addWhenLocked', 'editOwn', 'editAny', 'recordPaymentFor', 'profile'];
const MANAGER_WHEN_INVITE: Action[] = ['invite', 'addPeople', 'addPlaceholder'];
/** Member and Sub share the same ordinary access per roles.json. */
const ORDINARY_ACTIONS: Action[] = ['view', 'add', 'editOwn', 'profile'];

/** Drive every permission check from this, not from the role name directly. */
export function can(role: Role, action: Action, managersInvite: boolean): boolean {
  if (role === 'Admin') return ADMIN_ACTIONS.includes(action);
  if (role === 'Manager') return MANAGER_BASE.includes(action) || (managersInvite && MANAGER_WHEN_INVITE.includes(action));
  return ORDINARY_ACTIONS.includes(action);
}

export interface PermissionContext {
  role: Role;
  isAdmin: boolean;
  locked: boolean;
  myUserId: string;
  managersInvite: boolean;
}

/** Admin/Manager may edit or delete any expense (even while locked); Member/Sub may only touch their own, and never while locked. */
export function canEditTxn(ctx: PermissionContext, txn: Txn): boolean {
  if (txn.kind === 'PAYMENT') return false; // payments may be deleted but never edited
  if (can(ctx.role, 'editAny', ctx.managersInvite)) return true;
  if (ctx.locked) return false;
  return txn.createdBy === ctx.myUserId || txn.paidBy === ctx.myUserId;
}

/** Payer, receiver, or admin/manager may delete a payment; expenses follow the same rule as editing. */
export function canDeleteTxn(ctx: PermissionContext, txn: Txn): boolean {
  if (txn.kind === 'PAYMENT') {
    if (can(ctx.role, 'editAny', ctx.managersInvite)) return true;
    return txn.paidBy === ctx.myUserId || txn.splitAmong[0] === ctx.myUserId;
  }
  return canEditTxn(ctx, txn);
}

/** Admin/Manager may always add, even while locked; Member/Sub are blocked by the lock. */
export function canAddTxn(ctx: PermissionContext): boolean {
  if (can(ctx.role, 'addWhenLocked', ctx.managersInvite)) return true;
  return !ctx.locked;
}

export const canLockGroup = (ctx: PermissionContext) => can(ctx.role, 'lock', ctx.managersInvite);
export const canCloseCycle = (ctx: PermissionContext) => can(ctx.role, 'closeCycle', ctx.managersInvite);
export const canSetRole = (ctx: PermissionContext) => can(ctx.role, 'setRole', ctx.managersInvite);
export const canRemoveMember = (ctx: PermissionContext) => can(ctx.role, 'removeMember', ctx.managersInvite);
export const canSetSubAmount = (ctx: PermissionContext) => can(ctx.role, 'setSubAmount', ctx.managersInvite);
export const canTransferAdmin = (ctx: PermissionContext) => can(ctx.role, 'transferAdmin', ctx.managersInvite);
export const canInvite = (ctx: PermissionContext) => can(ctx.role, 'invite', ctx.managersInvite);
export const canAddPeople = (ctx: PermissionContext) => can(ctx.role, 'addPeople', ctx.managersInvite);
export const canAddPlaceholder = (ctx: PermissionContext) => can(ctx.role, 'addPlaceholder', ctx.managersInvite);
/** Settle-up payments remain available even in a locked group. */
export const canRecordPayment = () => true;
/** Sub role and identity must stay hidden from Member/Sub dashboards and pickers (AGENT_BUILD_SPEC.md §12.3). */
export const canSeeSubs = (ctx: PermissionContext) => ctx.isAdmin || ctx.role === 'Manager';
