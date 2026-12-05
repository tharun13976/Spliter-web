import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import WelcomePage from '@/features/auth/WelcomePage';
import MorePage from '@/features/more/MorePage';
import HelpPage from '@/features/help/HelpPage';

const defaults = { ...FEATURE_FLAGS };

afterEach(() => {
  cleanup();
  Object.assign(FEATURE_FLAGS, defaults);
  vi.resetModules();
});

const inRouter = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('feature flags', () => {
  it('shows create group, and Bills when enabled', () => {
    inRouter(<><WelcomePage /><MorePage /></>);
    expect(screen.getByRole('link', { name: /Create a group/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bills' })).toBeInTheDocument();
  });

  it('hides create group from the welcome screen when createGroup is false, but keeps joining', () => {
    FEATURE_FLAGS.createGroup = false;
    inRouter(<WelcomePage />);
    expect(screen.queryByRole('link', { name: /Create a group/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Join with an invitation/ })).toBeInTheDocument();
  });

  it('hides Ledger entry points when personalLedger is false', () => {
    FEATURE_FLAGS.personalLedger = false;
    inRouter(<><WelcomePage /><MorePage /><HelpPage /></>);
    expect(screen.queryByRole('link', { name: 'Bills' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ledger' })).not.toBeInTheDocument();
    expect(screen.queryByText(/personal Ledger stays separate/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ledger' })).not.toBeInTheDocument();
  });

  it('redirects /create-group and /ledger routes when their flags are false', async () => {
    vi.resetModules();
    const flags = (await import('@/config/featureFlags')).FEATURE_FLAGS;
    flags.createGroup = false;
    flags.personalLedger = false;
    const { router } = await import('@/router');
    const { RouterProvider, Navigate } = await import('react-router-dom');
    render(<RouterProvider router={router} />);
    await act(() => router.navigate('/create-group'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));

    // Routes inside the signed-in shell are only reachable after sign-in, so check the route table.
    const byPath = new Map<string, { element?: { type: unknown } }>();
    const walk = (routes: typeof router.routes) => routes.forEach((r) => {
      if (r.path) byPath.set(r.path, r as never);
      if (r.children) walk(r.children);
    });
    walk(router.routes);
    for (const path of ['/ledger-setup', '/ledger', '/ledger/:backendId/:groupId', '/bills']) {
      expect(byPath.get(path)?.element?.type, path).toBe(Navigate);
    }
    router.dispose();
  });
});
