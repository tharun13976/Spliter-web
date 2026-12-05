import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Member } from '@/api/spliter-api';
import { SpliterClient } from '@/api/client';
import { canAddTxn } from '@/core/permissions';
import { ExpenseForm } from '@/features/groups/ExpenseForm';
import { BillForm } from '@/features/bills/BillForm';
import { ConsentFields } from '@/features/auth/ConsentFields';
import SignUpPage from '@/features/auth/SignUpPage';
import JoinPage from '@/features/groups/JoinPage';
import AddPage from '@/features/home/AddPage';
import { encodeToken } from '@/core/invite';
import { clientRegistry } from '@/api/client';
import { useSessionStore, type BackendSession } from '@/store/session';
import { useSpacesStore } from '@/store/spaces';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.setState({ sessions: {}, hydrated: false });
  useSpacesStore.setState({ selected: null, lastAdd: null, hydrated: false });
});

const memberList: Member[] = [
  { userId: 'u1', name: 'Asha', status: 'Active', role: 'Member', placeholder: false },
  { userId: 'u2', name: 'Bala', status: 'Active', role: 'Member', placeholder: false },
  { userId: 'sub', name: 'Hidden sub', status: 'Active', role: 'Sub', placeholder: false },
];

describe('auth, consent, and split components', () => {
  it('keeps web optional consent off and exposes only browser-appropriate options', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ConsentFields onChange={onChange} />);
    const checks = screen.getAllByRole('checkbox');
    expect(checks).toHaveLength(4);
    expect(checks.map((checkbox) => (checkbox as HTMLInputElement).checked)).toEqual([false, false, false, false]);
    expect(screen.queryByText(/SMS|notification access/i)).not.toBeInTheDocument();
    await user.click(checks[0]);
    expect(onChange).toHaveBeenLastCalledWith(true, {
      billReminders: false, screenshotScan: false, invitationNotices: false,
    });
  });

  it('shows the one-time-code hint and accepts a pasted numeric code before profile setup', async () => {
    const user = userEvent.setup();
    vi.spyOn(SpliterClient.prototype, 'ping').mockResolvedValue({
      message: 'Spliter backend', version: 9, apiVersion: 1, accounts: true, identity: 'email', mode: '',
    });
    vi.spyOn(SpliterClient.prototype, 'startSignUp').mockResolvedValue({ sent: true, expiresInMinutes: 10 });
    render(<MemoryRouter initialEntries={['/sign-up']}><SignUpPage /></MemoryRouter>);

    await user.type(screen.getByLabelText('Backend address'), 'https://script.google.com/macros/s/TEST/exec');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.type(screen.getByLabelText('Email'), 'asha@example.org');
    await user.click(screen.getByRole('button', { name: 'Send me a code' }));

    const code = await screen.findByLabelText('Code');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    await user.type(code, '12 34 56');
    expect(code).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('heading', { name: 'Set up your account' })).toBeInTheDocument();
  });

  it('strips an invitation fragment, checks its details, and passes the invite outside the URL', async () => {
    const user = userEvent.setup();
    const scriptUrl = 'https://script.google.com/macros/s/TEST/exec';
    const token = encodeToken(scriptUrl, 'K7M2QX9P');
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        ok: true,
        data: { groupName: 'House', role: 'Member', expiresAt: '2027-01-01T00:00:00.000Z', invitedBy: 'Asha', memberCount: 3, forName: '', email: 'a***@e***.org', hasAccount: false },
        apiVersion: 1, scriptVersion: 9,
      }),
    });
    vi.stubGlobal('fetch', fetchImpl);
    window.history.replaceState({}, '', `/join#${token}`);

    render(
      <BrowserRouter>
        <Routes>
          <Route path="/join" element={<JoinPage />} />
          <Route path="/sign-up" element={<AuthStateProbe />} />
        </Routes>
      </BrowserRouter>,
    );

    expect(window.location.hash).toBe('');
    expect(await screen.findByLabelText('Invitation')).toHaveValue(token);
    await user.click(screen.getByRole('button', { name: 'Check invitation' }));
    expect(await screen.findByText('House')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create account to join' }));
    expect(screen.getByRole('status')).toHaveTextContent(JSON.stringify({ invite: 'K7M2QX9P', backendUrl: scriptUrl }));
    expect(window.location.search).toBe('');
  });

  it('validates exact split inputs and never offers Sub members in the split picker', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ExpenseForm members={memberList} currentUserId="u1" busy={false} error={null} onSubmit={onSubmit} submitLabel="Save expense" />);

    await user.type(screen.getByLabelText('What was it for?'), 'Dinner');
    await user.type(screen.getByLabelText('Amount'), '10.00');
    await user.click(screen.getByLabelText('Exact'));
    expect(screen.queryByText('Hidden sub')).not.toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save expense' });
    await user.clear(screen.getByLabelText('Amount for Asha'));
    await user.type(screen.getByLabelText('Amount for Asha'), '3.00');
    expect(save).toBeDisabled();
    await user.clear(screen.getByLabelText('Amount for Bala'));
    await user.type(screen.getByLabelText('Amount for Bala'), '7.00');
    expect(screen.getByLabelText('Amount for Asha')).toHaveValue('3.00');
    expect(screen.getByLabelText('Amount for Bala')).toHaveValue('7.00');
    expect(save).toBeEnabled();
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      item: 'Dinner', amountPaise: 1000, splitType: 'EXACT',
      splitAmong: ['u1', 'u2'], splitValues: { u1: 300, u2: 700 },
    }));
  });

  it('blocks locked member adds but allows locked manager adds', () => {
    const base = { isAdmin: false, locked: true, myUserId: 'u1', managersInvite: false };
    expect(canAddTxn({ ...base, role: 'Member' })).toBe(false);
    expect(canAddTxn({ ...base, role: 'Manager' })).toBe(true);
    expect(canAddTxn({ ...base, role: 'Admin', isAdmin: true })).toBe(true);
  });
});

describe('bill, Add destination, and API error components', () => {
  it('validates and submits a bill against the chosen destination', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<BillForm spaces={[{ groupId: 'personal-1', label: 'My Ledger' }]} busy={false} error={null} submitLabel="Save bill" onSubmit={onSubmit} />);

    const save = screen.getByRole('button', { name: 'Save bill' });
    await user.click(save);
    expect(onSubmit).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Name'), 'Electricity');
    await user.type(screen.getByLabelText('Amount'), '42.50');
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Electricity', amountPaise: 4250, defaultSpace: 'personal-1', category: 'Food',
    }));
  });

  it('keeps a Ledger Add write on its explicit personal backend and identity', async () => {
    const user = userEvent.setup();
    const groupSession = makeSession('group-backend', 'group-sheet', [{
      userId: 'group-user', groupId: 'group-1', groupName: 'House', role: 'Admin', isAdmin: true, kind: 'GROUP',
    }]);
    const ledgerSession = makeSession('ledger-backend', 'ledger-sheet', [{
      userId: 'self', groupId: 'personal-1', groupName: 'Ledger', role: 'Admin', isAdmin: true, kind: 'PERSONAL',
    }]);
    useSessionStore.setState({ sessions: { 'group-backend': groupSession, 'ledger-backend': ledgerSession }, hydrated: true });
    useSpacesStore.setState({ selected: null, lastAdd: null, hydrated: true });
    const call = vi.fn().mockResolvedValue({ transactionId: 'txn-1' });
    vi.spyOn(clientRegistry, 'get').mockReturnValue({ call } as unknown as SpliterClient);

    render(
      <MemoryRouter initialEntries={['/add']}>
        <Routes>
          <Route path="/add" element={<AddPage />} />
          <Route path="/ledger" element={<h1>Ledger saved</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: /My ledger/i }));
    await user.type(screen.getByLabelText('What was it for?'), 'Personal groceries');
    await user.type(screen.getByLabelText('Amount'), '25.00');
    await user.click(screen.getByLabelText('Groceries'));
    await user.click(screen.getByRole('button', { name: 'Save entry' }));

    await screen.findByRole('heading', { name: 'Ledger saved' });
    expect(clientRegistry.get).toHaveBeenCalledWith('ledger-backend', 'https://script.google.com/macros/s/ledger-sheet/exec', 'session-ledger-backend');
    expect(call).toHaveBeenCalledWith('addExpense', expect.objectContaining({
      groupId: 'personal-1', paidBy: 'self', splitAmong: ['self'], item: 'Personal groceries',
      amount: 25, category: 'Groceries', entryType: 'Expense',
    }));
    expect(call.mock.calls[0][1]).not.toHaveProperty('groupId', 'group-1');
  });

  it('clears only the expired API session and reports the code to its caller', async () => {
    const onSessionEnded = vi.fn();
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({ ok: false, code: 'SESSION_EXPIRED', error: 'expired', apiVersion: 1, scriptVersion: 9 }),
    });
    const client = new SpliterClient('https://script.google.com/macros/s/TEST/exec', 'token', { fetchImpl, onSessionEnded });
    await expect(client.call('home')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(client.session).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledOnce();
  });
});

function makeSession(backendId: string, scriptId: string, memberships: BackendSession['memberships']): BackendSession {
  return {
    backendId,
    scriptUrl: `https://script.google.com/macros/s/${scriptId}/exec`,
    email: 'person@example.org',
    salt: '00'.repeat(16),
    sessionToken: `session-${backendId}`,
    account: { accountId: `account-${backendId}`, email: 'person@example.org', displayName: 'Person', avatar: '', color: '', prefs: {} },
    memberships,
  };
}

function AuthStateProbe() {
  const location = useLocation();
  return <output role="status">{JSON.stringify(location.state)}</output>;
}
