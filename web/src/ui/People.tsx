import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { SpliterClient } from '../api/spliterClient.ts';
import { call, callIn } from '../api/typed.ts';
import type { InviteCreated, InviteRow, Member, Person, Snapshot } from '../api/spliter-api.d.ts';
import { encodeInvite } from '../core/inviteToken.ts';
import { can } from '../core/permissions.ts';
import { HelpTip, Notice, Spinner, errMsg, useLoad } from './common.tsx';

type Assignable = 'Member' | 'Manager' | 'Sub';
const ROLE_LABEL: Record<string, string> = { Admin: 'Admin', Manager: 'Manager', Member: 'Member', Sub: 'Sub-member' };

async function shareOrCopy(text: string): Promise<'shared' | 'copied' | null> {
  if (typeof navigator.share === 'function') { try { await navigator.share({ text }); return 'shared'; } catch { return null; } }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return null; }
}

function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let live = true; QRCode.toDataURL(text, { margin: 1, width: 192 }).then(s => { if (live) setSrc(s); }).catch(() => {}); return () => { live = false; }; }, [text]);
  return src ? <img src={src} width={192} height={192} alt="QR code for the invite link" /> : null;
}

/** Admin (and Manager when allowed): create one-time invites, see pending ones, revoke. */
export function InviteSection({ client, snap, url }: { client: SpliterClient; snap: Snapshot; url: string }) {
  const g = snap.group;
  const allowed = can(snap.me.role, 'invite', { managersInvite: g.managersInvite });
  const [role, setRole] = useState<Assignable>('Member');
  const [ttl, setTtl] = useState<24 | 48 | 168>(48);
  const [note, setNote] = useState('');
  const [claim, setClaim] = useState('');
  const [made, setMade] = useState<{ inv: InviteCreated; token: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useLoad<InviteRow[]>(null, () => (allowed ? callIn(client, snap.group.groupId, 'listInvites') : Promise.resolve([])), [client, g.groupId, allowed]);

  if (!allowed) return null;
  const placeholders = snap.members.filter(m => m.placeholder && m.status === 'Active');
  const link = made ? `https://${location.host}/join#${made.token}` : '';

  const create = async () => {
    setBusy(true); setError(null); setMsg(null);
    try {
      const inv = await callIn(client, snap.group.groupId, 'createInvite', { role, ttlHours: ttl, ...(note.trim() ? { note: note.trim() } : {}), ...(claim ? { claimUserId: claim } : {}) });
      setMade({ inv, token: encodeInvite(url, inv.code.replace(/-/g, '')) });
      setNote(''); setClaim('');
      list.reload();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    setError(null);
    try { await callIn(client, snap.group.groupId, 'revokeInvite', { inviteId: id }); list.reload(); } catch (e) { setError(errMsg(e)); }
  };
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setMsg(`${what} copied`); } catch { setMsg(`Couldn't copy. Select the ${what.toLowerCase()} and copy it by hand.`); }
  };

  return (
    <section className="card">
      <h2>Invite people <HelpTip topic="inviteLink" /></h2>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice>{msg}</Notice>}
      <div className="row">
        <label>Role
          <select value={role} onChange={e => setRole(e.target.value as Assignable)}>
            <option value="Member">Member</option>
            {snap.me.role === 'Admin' && <option value="Manager">Manager</option>}
            {snap.me.role === 'Admin' && <option value="Sub">Sub-member</option>}
          </select>
        </label>
        <label>Valid for
          <select value={ttl} onChange={e => setTtl(Number(e.target.value) as 24 | 48 | 168)}>
            <option value={24}>24 hours</option><option value={48}>48 hours</option><option value={168}>7 days</option>
          </select>
        </label>
      </div>
      {placeholders.length > 0 && (
        <label>For someone already listed (optional)
          <select value={claim} onChange={e => setClaim(e.target.value)}>
            <option value="">A new person</option>
            {placeholders.map(p => <option key={p.userId} value={p.userId}>{p.name}</option>)}
          </select>
        </label>
      )}
      <input aria-label="Note (optional)" placeholder="Note, e.g. for Ravi (optional)" maxLength={80} value={note} onChange={e => setNote(e.target.value)} />
      <button type="button" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create invite'}</button>

      {made && (
        <div className="card">
          <p>Code <strong className="code-inline">{made.inv.code}</strong> · {ROLE_LABEL[made.inv.role]} · expires {new Date(made.inv.expiresAt).toLocaleString()}</p>
          <p className="muted small">The code is shown only now and works once.</p>
          <Qr text={link} />
          <div className="row">
            <button type="button" className="secondary" onClick={() => copy(link, 'Invite link')}>Copy invite link</button>
            <button type="button" className="secondary" onClick={() => copy(made.inv.code, 'Code')}>Copy code</button>
            <button type="button" className="secondary" onClick={async () => { const r = await shareOrCopy(`Join "${g.name}" on Spliter: ${link}`); if (r === 'copied') setMsg('Invite link copied'); }}>Share</button>
          </div>
        </div>
      )}

      <h3>Pending invites</h3>
      {!list.data ? <Spinner /> : (() => {
        const pending = list.data.filter(i => i.status === 'PENDING');
        return pending.length === 0 ? <p className="muted small">None right now.</p> : (
          <ul className="plain">
            {pending.map(i => (
              <li key={i.inviteId} className="row between">
                <span>{ROLE_LABEL[i.role]}{i.forName && ` for ${i.forName}`}{i.note && ` · ${i.note}`}<span className="muted small"> · until {new Date(i.expiresAt).toLocaleString()}</span></span>
                <button type="button" className="secondary danger" onClick={() => revoke(i.inviteId)}>Revoke</button>
              </li>
            ))}
          </ul>
        );
      })()}
    </section>
  );
}

/** Pick people you already know from your other groups and invite them (they see an invitation on Home). */
export function AddPeopleSection({ client, snap }: { client: SpliterClient; snap: Snapshot }) {
  const allowed = can(snap.me.role, 'addPeople', { managersInvite: snap.group.managersInvite });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [role, setRole] = useState<Assignable>('Member');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const people = useLoad<Person[]>(null, () => (open ? call(client, 'listPeople', { groupId: snap.group.groupId }) : Promise.resolve([])), [client, snap.group.groupId, open]);
  if (!allowed) return null;

  const shown = (people.data ?? []).filter(p => !p.alreadyIn && p.displayName.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const send = async () => {
    setBusy(true); setError(null); setMsg(null);
    try {
      const r = await callIn(client, snap.group.groupId, 'addPeople', { accountIds: picked, role });
      const skipped = r.skipped.length ? ` ${r.skipped.length} skipped (already in, already invited or recently declined).` : '';
      setMsg(`Invited ${r.invited.length}.${skipped}`); setPicked([]); people.reload();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>Add people I know</h2>
      {!open ? <button type="button" className="secondary" onClick={() => setOpen(true)}>Choose from my groups</button> : (
        <>
          {error && <Notice kind="error">{error}</Notice>}
          {msg && <Notice>{msg}</Notice>}
          <input type="search" aria-label="Search people" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
          {!people.data ? <Spinner /> : shown.length === 0 ? <p className="muted small">No one to add.</p> : (
            <ul className="plain">
              {shown.map(p => (
                <li key={p.accountId}>
                  <label className="check">
                    <input type="checkbox" checked={picked.includes(p.accountId)} onChange={() => toggle(p.accountId)} />
                    {p.avatar} {p.displayName}{p.groupsInCommon.length > 0 && <span className="muted small"> · also in: {p.groupsInCommon.join(', ')}</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <label>Role
            <select value={role} onChange={e => setRole(e.target.value as Assignable)}>
              <option value="Member">Member</option>
              {snap.me.role === 'Admin' && <option value="Manager">Manager</option>}
              {snap.me.role === 'Admin' && <option value="Sub">Sub-member</option>}
            </select>
          </label>
          <button type="button" disabled={busy || picked.length === 0} onClick={send}>{busy ? 'Inviting…' : `Invite ${picked.length || ''}`.trim()}</button>
        </>
      )}
    </section>
  );
}

/** Sections: Admin · Managers · Members · Sub-members (Admin/Manager only) · Invited. Row actions are Admin only. */
export function MembersSection({ client, snap, onChanged }: { client: SpliterClient; snap: Snapshot; onChanged: () => void }) {
  const g = snap.group;
  const role = snap.me.role;
  const isAdmin = can(role, 'setRole');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [pin, setPin] = useState('');
  const [resetFor, setResetFor] = useState<{ name: string; code: string; expiresAt: string } | null>(null);

  const guard = async (fn: () => Promise<void>) => { setError(null); setMsg(null); try { await fn(); onChanged(); } catch (e) { setError(errMsg(e)); } };
  const active = snap.members.filter(m => m.status === 'Active');
  const invited = snap.members.filter(m => m.status === 'Invited');
  const seeSubs = role === 'Admin' || role === 'Manager';
  const subs = active.filter(m => m.role === 'Sub');
  const groups: [string, Member[]][] = [
    ['Admin', active.filter(m => m.role === 'Admin')],
    ['Managers', active.filter(m => m.role === 'Manager')],
    ['Members', active.filter(m => m.role === 'Member')],
    ...(seeSubs ? [['Sub-members', subs] as [string, Member[]]] : []),
    ['Invited', invited],
  ];

  const row = (m: Member) => {
    const me = m.userId === snap.me.userId;
    const open = openRow === m.userId;
    return (
      <li key={m.userId}>
        <div className="row between">
          <span>{m.avatar} {m.name}{me && ' (you)'}{m.placeholder && ' (not joined yet)'}</span>
          {isAdmin && m.status !== 'Inactive' && !(me && m.role === 'Admin') && (
            <button type="button" className="secondary" aria-expanded={open} onClick={() => { setOpenRow(open ? null : m.userId); setRename(m.name); setPin(''); }}>Manage</button>
          )}
          {isAdmin && me && <button type="button" className="secondary" aria-expanded={open} onClick={() => { setOpenRow(open ? null : m.userId); setRename(m.name); }}>Rename</button>}
        </div>
        {open && (
          <div className="card">
            {m.status === 'Invited' ? (
              <button type="button" className="secondary danger" onClick={() => guard(async () => { await callIn(client, snap.group.groupId, 'cancelInvitation', { targetUserId: m.userId }); setOpenRow(null); })}>Cancel invitation</button>
            ) : (
              <>
                {!me && (
                  <label>Role
                    <select value={m.role === 'Admin' ? '' : m.role} onChange={e => {
                      const r = e.target.value as Assignable;
                      if (r === 'Sub' && !confirm(`Make ${m.name} a sub-member? Their old splits stay as recorded; new splits can't include them.`)) return;
                      void guard(async () => { await callIn(client, snap.group.groupId, 'setRole', { targetUserId: m.userId, role: r }); });
                    }}>
                      <option value="Manager">Manager</option><option value="Member">Member</option><option value="Sub">Sub-member</option>
                    </select>
                  </label>
                )}
                <form className="row" onSubmit={e => { e.preventDefault(); const n = rename.trim(); if (n) void guard(async () => { await callIn(client, snap.group.groupId, 'renameMember', { targetUserId: m.userId, name: n }); }); }}>
                  <input aria-label="Name" value={rename} onChange={e => setRename(e.target.value)} />
                  <button type="submit" className="secondary" disabled={!rename.trim() || rename.trim() === m.name}>Rename</button>
                </form>
                {!me && !m.placeholder && (
                  <>
                    <input type="password" inputMode="numeric" autoComplete="off" aria-label="Admin PIN" placeholder="Admin PIN" value={pin} onChange={e => setPin(e.target.value)} />
                    <div className="row">
                      <button type="button" className="secondary" disabled={!/^\d{4,8}$/.test(pin)} onClick={() => { if (confirm(`Make ${m.name} the admin? You become a manager.`)) void guard(async () => { await callIn(client, snap.group.groupId, 'transferAdmin', { toUserId: m.userId, pin }); setPin(''); setOpenRow(null); setMsg(`${m.name} is now the admin`); }); }}>Make admin</button>
                      <button type="button" className="secondary" onClick={() => guard(async () => { const r = await callIn(client, snap.group.groupId, 'createResetCode', { targetUserId: m.userId }); setResetFor({ name: r.name, code: r.code, expiresAt: r.expiresAt }); })}>Password reset code</button>
                    </div>
                  </>
                )}
                {!me && <button type="button" className="secondary danger" onClick={() => { if (confirm(`Remove ${m.name}?`)) void guard(async () => { await callIn(client, snap.group.groupId, 'removeUser', { targetUserId: m.userId }); setOpenRow(null); }); }}>Remove</button>}
              </>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section className="card">
      <h2>Members <HelpTip topic="roles" /> <HelpTip topic="subMember" /></h2>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice>{msg}</Notice>}
      {resetFor && (
        <Notice kind="warn">
          Give {resetFor.name} this code: <strong className="code-inline">{resetFor.code}</strong>. It works once and expires {new Date(resetFor.expiresAt).toLocaleTimeString()}. They use it under "Forgot password".{' '}
          <button type="button" className="link" onClick={() => setResetFor(null)}>Hide</button>
        </Notice>
      )}
      {groups.map(([title, list]) => list.length > 0 && (
        <div key={title}>
          <h3>{title}</h3>
          <ul className="plain">{list.map(row)}</ul>
        </div>
      ))}
      {!seeSubs && subs.length > 0 && <p className="muted small">Includes {subs.length} sub-member{subs.length === 1 ? '' : 's'}.</p>}
      {can(role, 'addPlaceholder', { managersInvite: g.managersInvite }) && (
        <form className="row" onSubmit={e => { e.preventDefault(); const n = newName.trim(); if (n) void guard(async () => { await callIn(client, snap.group.groupId, 'addUser', { name: n }); setNewName(''); }); }}>
          <input aria-label="Add a person who hasn't joined yet" placeholder="Add a person who hasn't joined yet" value={newName} onChange={e => setNewName(e.target.value)} />
          <button type="submit" className="secondary" disabled={!newName.trim()}>Add</button>
        </form>
      )}
    </section>
  );
}
