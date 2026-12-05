import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { GuestOnly } from '@/ui/GuestOnly';
import CreateGroupPage from '@/features/groups/CreateGroupPage';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSessionStore, type BackendSession } from '@/store/session';

const session = { backendId: 'b1', scriptUrl: 'https://script.google.com/macros/s/x/exec', email: 'a@b.co', salt: '', sessionToken: 't', account: {}, memberships: [] } as unknown as BackendSession;

function signIn() {
  useSessionStore.setState({ sessions: { b1: session }, hydrated: true });
  useCurrentBackendStore.setState({ backendId: 'b1', hydrated: true });
}
function signOut() {
  useSessionStore.setState({ sessions: {}, hydrated: true });
  useCurrentBackendStore.setState({ backendId: null, hydrated: true });
}

afterEach(() => { cleanup(); signOut(); });

describe('signed-in routing', () => {
  const routes = (
    <Routes>
      <Route path="/welcome" element={<GuestOnly><h1>Welcome</h1></GuestOnly>} />
      <Route path="/" element={<h1>Home</h1>} />
      <Route path="/create-group" element={<CreateGroupPage />} />
    </Routes>
  );

  it('sends a signed-in visitor from Welcome / sign-in to Home', () => {
    signIn();
    render(<MemoryRouter initialEntries={['/welcome']}>{routes}</MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
  });

  it('still shows Welcome when signed out', () => {
    signOut();
    render(<MemoryRouter initialEntries={['/welcome']}>{routes}</MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
  });

  it('lets a signed-in person create a group without re-entering the backend address', () => {
    signIn();
    render(<MemoryRouter initialEntries={['/create-group']}>{routes}</MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Set up your group' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Backend address')).not.toBeInTheDocument();
  });

  it('asks signed-out people for the backend address first', () => {
    signOut();
    render(<MemoryRouter initialEntries={['/create-group']}>{routes}</MemoryRouter>);
    expect(screen.getByLabelText('Backend address')).toBeInTheDocument();
  });
});
