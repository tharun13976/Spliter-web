import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSpacesStore } from '@/store/spaces';
import { useConsentStore } from '@/store/consent';
import { exitDemo, isDemoBackend } from '@/features/demo';

export default function App() {
  useEffect(() => {
    // Rehydrate persisted stores from IndexedDB once on boot (AGENT_BUILD_SPEC.md §3.2).
    void Promise.all([
      useSessionStore.getState().hydrate(),
      useCurrentBackendStore.getState().hydrate(),
      useSpacesStore.getState().hydrate(),
      useConsentStore.getState().hydrate(),
    ]).then(async () => {
      const hasDemoSession = Object.keys(useSessionStore.getState().sessions).some(isDemoBackend);
      if (hasDemoSession || isDemoBackend(useCurrentBackendStore.getState().backendId)) await exitDemo();
    });
  }, []);

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  );
}
