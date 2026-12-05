/**
 * Group Members tab (AGENT_BUILD_SPEC.md §7.3, §12.2, §12.3): Admin/Managers/Members sections, a
 * Sub-members section visible only to Admin/Manager, invite-by-email with pending/history, known
 * people from the same backend, role changes, removal, rename, and the per-cycle sub amount editor.
 * Server enforcement wins; this only hides controls the signed-in person can't use.
 */
import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { SpliterError } from '@/api/client';
import { parseRupees, formatRupees } from '@/core/money';
import {
  canAddPeople, canAddPlaceholder, canInvite, canRemoveMember, canSeeSubs, canSetRole, canSetSubAmount,
} from '@/core/permissions';
import { InviteQr } from './InviteQr';
import type { InviteEmailResult, InviteRole, InviteRow, Member, Person, Role } from '@/api/spliter-api';
import type { GroupOutletContext } from '@/features/groups/GroupShell';

const ASSIGNABLE_ROLES: InviteRole[] = ['Member', 'Manager', 'Sub'];

function MemberRow({
  member, canEditRole, canRemove, canEditSubAmount, busy, onRename, onSetRole, onRemove, onSetSubAmount,
}: {
  member: Member; canEditRole: boolean; canRemove: boolean; canEditSubAmount: boolean; busy: boolean;
  onRename: (name: string) => void; onSetRole: (role: InviteRole) => void; onRemove: () => void;
  onSetSubAmount: (rupees: string) => void;
}) {
  const [name, setName] = useState(member.name);
  const [subAmount, setSubAmount] = useState('');
  return (
    <li>
      <input aria-label={`Name for ${member.name}`} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} style={{ width: '10em' }} />
      <button type="button" disabled={busy || !name.trim() || name === member.name} onClick={() => onRename(name.trim())}>Save name</button>
      {member.status !== 'Active' && ` · ${member.status}`}
      {canEditRole && (
        <select aria-label={`Role for ${member.name}`} value={member.role === 'Admin' ? 'Member' : member.role} disabled={busy} onChange={(e) => onSetRole(e.target.value as InviteRole)}>
          {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      )}
      {canEditSubAmount && member.role === 'Sub' && (
        <>
          {' '}
          <input aria-label={`Sub amount for ${member.name}`} inputMode="decimal" placeholder="0.00" value={subAmount} disabled={busy} onChange={(e) => setSubAmount(e.target.value)} style={{ width: '5em' }} />
          <button type="button" disabled={busy || !subAmount} onClick={() => onSetSubAmount(subAmount)}>Set fixed amount</button>
        </>
      )}
      {canRemove && <button type="button" disabled={busy} onClick={onRemove}>Remove</button>}
    </li>
  );
}

export default function MembersTab() {
  const { groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const [people, setPeople] = useState<Person[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [emails, setEmails] = useState('');
  const [inviteRole, setInviteRole] = useState<InviteRole>('Member');
  const [placeholderName, setPlaceholderName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<InviteEmailResult[] | null>(null);

  const showInvite = canInvite(ctx);
  const showKnownPeople = canAddPeople(ctx);
  const showPlaceholder = canAddPlaceholder(ctx);
  const showSubs = canSeeSubs(ctx);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const inv = showInvite ? await client.call('listInvites', { groupId }) : null;
        const ppl = showKnownPeople ? await client.call('listPeople', { groupId }) : null;
        if (cancelled) return;
        if (inv) setInvites(inv);
        if (ppl) setPeople(ppl.filter((p) => !p.alreadyIn));
      } catch { /* non-fatal: the member list below still works */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, showInvite, showKnownPeople]);

  const sections: { title: string; role: Role; members: Member[] }[] = [
    { title: 'Admin', role: 'Admin', members: snapshot.members.filter((m) => m.role === 'Admin') },
    { title: 'Managers', role: 'Manager', members: snapshot.members.filter((m) => m.role === 'Manager') },
    { title: 'Members', role: 'Member', members: snapshot.members.filter((m) => m.role === 'Member') },
    ...(showSubs ? [{ title: 'Sub-members', role: 'Sub' as Role, members: snapshot.members.filter((m) => m.role === 'Sub') }] : []),
  ];
  const subMembers = snapshot.members.filter((m) => m.role === 'Sub');
  const subFixedPaiseTotal = snapshot.balances.filter((b) => b.role === 'Sub').reduce((a, b) => a + (b.fixedPaise ?? 0), 0);

  async function withBusy(id: string, fn: () => Promise<void>) {
    setBusyId(id);
    setError(null);
    try { await fn(); await refresh(); } catch (e) { setError(e instanceof SpliterError ? e.message : 'That action failed'); }
    finally { setBusyId(null); }
  }

  async function sendInvites() {
    const list = [...new Set(emails.split(/[,\n]/).map((e) => e.trim()).filter(Boolean))].slice(0, 10);
    if (list.length === 0) return;
    setBusyId('invite');
    setError(null);
    setResults(null);
    try {
      const r = await client.call('inviteByEmail', { groupId, emails: list, role: inviteRole });
      setResults(r.results);
      setEmails('');
      const refreshed = await client.call('listInvites', { groupId });
      setInvites(refreshed);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't send those invitations");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="group-panel-stack">
      {error && <p role="alert">{error}</p>}

      {sections.map(({ title, members }) => (
        members.length > 0 && (
          <div key={title}>
            <h2>{title}</h2>
            {title === 'Sub-members' && (
              <p>Includes {formatRupees(subFixedPaiseTotal)} for {subMembers.length} sub-member(s) this cycle.</p>
            )}
            <ul>
              {members.map((m) => (
                <MemberRow
                  key={m.userId}
                  member={m}
                  busy={busyId === m.userId}
                  canEditRole={canSetRole(ctx) && m.role !== 'Admin' && m.userId !== snapshot.me.userId}
                  canRemove={canRemoveMember(ctx) && m.role !== 'Admin'}
                  canEditSubAmount={canSetSubAmount(ctx)}
                  onRename={(name) => withBusy(m.userId, () => client.call('renameMember', { groupId, name, targetUserId: m.userId }).then(() => {}))}
                  onSetRole={(role) => withBusy(m.userId, () => client.call('setRole', { groupId, targetUserId: m.userId, role }).then(() => {}))}
                  onRemove={() => { if (confirm(`Remove ${m.name} from the group?`)) withBusy(m.userId, () => client.call('removeUser', { groupId, targetUserId: m.userId }).then(() => {})); }}
                  onSetSubAmount={(rupees) => {
                    const amountPaise = parseRupees(rupees);
                    if (amountPaise == null) { setError('Enter a valid amount'); return; }
                    withBusy(m.userId, () => client.call('setSubAmount', { groupId, targetUserId: m.userId, amountPaise }).then(() => {}));
                  }}
                />
              ))}
            </ul>
          </div>
        )
      ))}

      {!showSubs && snapshot.members.some((m) => m.role === 'Sub') && (
        <p>Includes a fixed amount for this group's sub-member(s) this cycle.</p>
      )}

      {showPlaceholder && (
        <div>
          <h2>Add a name-only member</h2>
          <p>For people who aren't using the app yet. They can be replaced by a real invite later.</p>
          <input aria-label="New member name" value={placeholderName} onChange={(e) => setPlaceholderName(e.target.value)} />
          <button
            type="button"
            disabled={busyId === 'placeholder' || !placeholderName.trim()}
            onClick={() => withBusy('placeholder', async () => { await client.call('addUser', { groupId, name: placeholderName.trim() }); setPlaceholderName(''); })}
          >
            Add
          </button>
        </div>
      )}

      {showKnownPeople && people.length > 0 && (
        <div>
          <h2>People you already know</h2>
          <ul>
            {people.map((p) => (
              <li key={p.accountId}>
                {p.displayName}
                {' '}
                <button type="button" disabled={busyId === p.accountId} onClick={() => withBusy(p.accountId, () => client.call('addPeople', { groupId, accountIds: [p.accountId] }).then(() => {}))}>
                  Add to group
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showInvite && (
        <div>
          <h2>Invite by email</h2>
          <p>Up to 10 at once, one line or comma-separated each.</p>
          <textarea aria-label="Email addresses to invite" rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} />
          <p>
            <label htmlFor="invite-role">Role</label>{' '}
            <select id="invite-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as InviteRole)}>
              {ASSIGNABLE_ROLES.filter((r) => ctx.isAdmin || r === 'Member').map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </p>
          <button type="button" disabled={busyId === 'invite' || !emails.trim()} onClick={sendInvites}>
            {busyId === 'invite' ? 'Sending…' : 'Send invitations'}
          </button>
          {results && (
            <ul>
              {results.map((r) => (
                <li key={r.email}>
                  {r.email}: {r.status}
                  {r.status === 'EMAIL_FAILED' && r.code && ` — share this code by hand: ${r.code}`}
                  {(r.link || r.token || r.code) && <InviteQr value={r.link || r.token || r.code || ''} />}
                </li>
              ))}
            </ul>
          )}

          {invites.length > 0 && (
            <>
              <h3>Pending and past invitations</h3>
              <ul>
                {invites.map((inv) => (
                  <li key={inv.inviteId}>
                    {inv.email} · {inv.role} · {inv.status} · sent {inv.sentCount}x
                    {inv.status === 'PENDING' && (
                      <>
                        {' '}
                        <button
                          type="button"
                          disabled={busyId === inv.inviteId || inv.sentCount >= 5}
                          onClick={() => withBusy(inv.inviteId, () => client.call('resendInvite', { groupId, inviteId: inv.inviteId }).then(() => {}))}
                        >
                          Resend
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.inviteId}
                          onClick={() => withBusy(inv.inviteId, () => client.call('revokeInvite', { groupId, inviteId: inv.inviteId }).then(() => {}))}
                        >
                          Revoke
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
