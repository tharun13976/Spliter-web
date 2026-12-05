/**
 * Create a group (AGENT_BUILD_SPEC.md §7.1), three stages: owner backend URL (GET-checked), account
 * sign-up/sign-in on that backend, then group name/PIN/cycle. The first `createGroup` on a sheet
 * decides its mode, so this stops early if the sheet is already a personal ledger.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackLink } from '@/ui/BackLink';
import { useCurrentSession } from '@/features/auth/useSignedIn';
import { isDemoBackend } from '@/features/demo';
import { BackendField } from '@/features/auth/BackendField';
import { ConsentFields } from '@/features/auth/ConsentFields';
import { completeAuth } from '@/features/auth/completeAuth';
import { modeAllowsGroup } from '@/core/backend';
import { SpliterClient, SpliterError } from '@/api/client';
import { emailProblem, isValidEmail, normalizeEmail, passwordProblem, strength, cleanCode } from '@/core/rules';
import { useConsentStore } from '@/store/consent';
import { useSpacesStore } from '@/store/spaces';
import type { ConsentOptional } from '@/core/consent';
import type { Account, Ping } from '@/api/spliter-api';

type Step =
  | { name: 'backend' }
  | { name: 'auth'; url: string; ping: Ping }
  | { name: 'details'; backendId: string; url: string; session: string; account: Account };

export default function CreateGroupPage() {
  const { hydrated, session } = useCurrentSession();
  // Signed-in people already have a backend and account: go straight to the group details.
  const reusable = session && !isDemoBackend(session.backendId) ? session : undefined;
  const [step, setStep] = useState<Step>({ name: 'backend' });
  const [other, setOther] = useState(false);

  if (!hydrated) return null;

  if (reusable && !other && step.name === 'backend') {
    return <DetailsStep backendId={reusable.backendId} url={reusable.scriptUrl} session={reusable.sessionToken} onOther={() => setOther(true)} />;
  }

  if (step.name === 'backend') {
    return (
      <main className="flow-page">
        <h1>Create a group</h1>
        <BackendField onReady={(url, ping) => {
          if (!modeAllowsGroup(ping)) {
            // Surfaced inline rather than silently swapped, so the person understands why.
            setStep({ name: 'backend' });
            alert('This sheet is already set up as a personal Ledger and cannot also host a group.');
            return;
          }
          setStep({ name: 'auth', url, ping });
        }} />
        <p><BackLink fallback={reusable ? '/groups' : '/welcome'} /></p>
      </main>
    );
  }

  if (step.name === 'auth') {
    return (
      <AuthStep
        url={step.url}
        onDone={(backendId, session, account) => setStep({ name: 'details', backendId, url: step.url, session, account })}
      />
    );
  }

  return <DetailsStep backendId={step.backendId} url={step.url} session={step.session} />;
}

function AuthStep({ url, onDone }: { url: string; onDone: (backendId: string, session: string, account: Account) => void }) {
  const [stage, setStage] = useState<'email' | 'password' | 'code' | 'profile'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirm, setConfirm] = useState('');
  const [consentOk, setConsentOk] = useState(false);
  const [optional, setOptional] = useState<ConsentOptional | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const acceptConsent = useConsentStore((s) => s.accept);

  async function submitEmail() {
    setError(null);
    const problem = emailProblem(email);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const normalized = normalizeEmail(email);
      const id = await client.identify(normalized);
      if (id.exists) { setStage('password'); return; }
      const sent = await client.startSignUp(normalized);
      if (!sent.sent) { setStage('password'); return; } // exists after all: route to password
      setStage('code');
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  async function submitPassword() {
    setError(null);
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const normalized = normalizeEmail(email);
      const result = await client.login(normalized, password);
      const backendId = await completeAuth(url, normalized, result.salt, result);
      onDone(backendId, result.session.token, result.account);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function submitCode() {
    setError(null);
    const digits = cleanCode(code);
    if (digits.length !== 6) { setError('Enter the 6-digit code'); return; }
    setStage('profile');
  }

  async function submitProfile() {
    setError(null);
    const normalized = normalizeEmail(email);
    const pwdProblem = passwordProblem(password, normalized);
    if (pwdProblem) { setError(pwdProblem); return; }
    if (password !== confirm) { setError("Passwords don't match"); return; }
    if (!consentOk) { setError('Please accept the required terms to continue'); return; }
    setBusy(true);
    try {
      const client = new SpliterClient(url);
      const result = await client.finishSignUp(normalized, code, password, displayName || undefined);
      await acceptConsent(optional ?? undefined);
      const backendId = await completeAuth(url, normalized, result.salt, result);
      onDone(backendId, result.session.token, result.account);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  if (stage === 'email') {
    return (
      <main className="flow-page">
        <h1>Sign in to create the group</h1>
        <label htmlFor="cg-email">Email</label>
        <input id="cg-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy || !isValidEmail(email)} onClick={submitEmail}>{busy ? 'Checking…' : 'Continue'}</button>
      </main>
    );
  }

  if (stage === 'password') {
    return (
      <main className="flow-page">
        <h1>Sign in</h1>
        <p>{email}</p>
        <label htmlFor="cg-password">Password</label>
        <input id="cg-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy || password === ''} onClick={submitPassword}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </main>
    );
  }

  if (stage === 'code') {
    return (
      <main className="flow-page">
        <h1>Check your email</h1>
        <p>We sent a 6-digit code to {email}. It's valid for 10 minutes.</p>
        <label htmlFor="cg-code">Code</label>
        <input id="cg-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={busy} onClick={submitCode}>Continue</button>
      </main>
    );
  }

  return (
    <main className="flow-page">
      <h1>Set up your account</h1>
      <label htmlFor="cg-name">Display name</label>
      <input id="cg-name" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      <label htmlFor="cg-new-password">Password</label>
      <input id="cg-new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <p>Strength: {strength(password, email)}</p>
      <label htmlFor="cg-confirm">Confirm password</label>
      <input id="cg-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <ConsentFields onChange={(required, opt) => { setConsentOk(required); setOptional(opt); }} />
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy || !consentOk} onClick={submitProfile}>{busy ? 'Creating…' : 'Create account'}</button>
    </main>
  );
}

function DetailsStep({ backendId, url, session, onOther }: { backendId: string; url: string; session: string; onOther?: () => void }) {
  const [groupName, setGroupName] = useState('');
  const [pin, setPin] = useState('');
  const [cycleType, setCycleType] = useState<'MONTHLY' | 'TRIP'>('MONTHLY');
  const [settlementDay, setSettlementDay] = useState('1');
  const [inviteEmails, setInviteEmails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setSelected = useSpacesStore((s) => s.setSelected);
  const setLastAdd = useSpacesStore((s) => s.setLastAdd);
  const navigate = useNavigate();

  async function submit() {
    setError(null);
    if (groupName.trim() === '') { setError('Enter a group name'); return; }
    if (!/^\d{4,8}$/.test(pin)) { setError('PIN must be 4-8 digits'); return; }
    const day = Number(settlementDay);
    if (cycleType === 'MONTHLY' && (!Number.isInteger(day) || day < 1 || day > 28)) {
      setError('Settlement day must be between 1 and 28');
      return;
    }
    setBusy(true);
    try {
      const client = new SpliterClient(url, session);
      const emails = inviteEmails.split(',').map((e) => e.trim()).filter(Boolean);
      const ref = await client.call('createGroup', {
        groupName: groupName.trim(), pin, cycleType,
        settlementDay: cycleType === 'MONTHLY' ? day : undefined,
        inviteEmails: emails.length > 0 ? emails.slice(0, 10) : undefined,
      });
      const space = { backendId, groupId: ref.groupId, userId: ref.userId, kind: 'GROUP' as const, groupName: groupName.trim(), role: 'Admin' as const };
      await setSelected(space);
      await setLastAdd(space);
      navigate(`/groups/${backendId}/${ref.groupId}/balances`);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't create the group");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flow-page">
      <h1>Set up your group</h1>
      <label htmlFor="cg-group-name">Group name</label>
      <input id="cg-group-name" value={groupName} onChange={(e) => setGroupName(e.target.value)} />

      <label htmlFor="cg-pin">Admin PIN (4-8 digits)</label>
      <input id="cg-pin" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />

      <fieldset>
        <legend>Cycle</legend>
        <label><input type="radio" name="cycleType" checked={cycleType === 'MONTHLY'} onChange={() => setCycleType('MONTHLY')} /> Monthly</label>
        <label><input type="radio" name="cycleType" checked={cycleType === 'TRIP'} onChange={() => setCycleType('TRIP')} /> Trip</label>
      </fieldset>

      {cycleType === 'MONTHLY' && (
        <>
          <label htmlFor="cg-settlement-day">Settlement day (1-28)</label>
          <input id="cg-settlement-day" inputMode="numeric" value={settlementDay} onChange={(e) => setSettlementDay(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        </>
      )}

      <label htmlFor="cg-invites">Invite people now (optional, comma-separated emails)</label>
      <input id="cg-invites" value={inviteEmails} onChange={(e) => setInviteEmails(e.target.value)} />

      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={submit}>{busy ? 'Creating…' : 'Create group'}</button>
      <p>
        <BackLink fallback="/groups" />
        {onOther && <> · <button type="button" className="link-button" onClick={onOther}>Use a different backend address</button></>}
      </p>
    </main>
  );
}
