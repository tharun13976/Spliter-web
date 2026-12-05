import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { AppShell } from '@/ui/AppShell';
import { GuestOnly } from '@/ui/GuestOnly';
import WelcomePage from '@/features/auth/WelcomePage';
import SignInPage from '@/features/auth/SignInPage';
import SignUpPage from '@/features/auth/SignUpPage';
import ForgotPasswordPage from '@/features/auth/ForgotPasswordPage';
import AccountPage from '@/features/account/AccountPage';
import HomePage from '@/features/home/HomePage';
import AddPage from '@/features/home/AddPage';
import GroupsPage from '@/features/groups/GroupsPage';
import CreateGroupPage from '@/features/groups/CreateGroupPage';
import JoinPage from '@/features/groups/JoinPage';
import GroupShell from '@/features/groups/GroupShell';
import BalancesTab from '@/features/groups/BalancesTab';
import ExpensesTab from '@/features/groups/ExpensesTab';
import PaymentsTab from '@/features/payments/PaymentsTab';
import MembersTab from '@/features/members/MembersTab';
import SettingsTab from '@/features/settings/SettingsTab';
import LedgerHome from '@/features/ledger/LedgerHome';
import LedgerSetupPage from '@/features/ledger/LedgerSetupPage';
import LedgerShell from '@/features/ledger/LedgerShell';
import LedgerOverviewPage from '@/features/ledger/LedgerOverviewPage';
import LedgerEntriesPage from '@/features/ledger/LedgerEntriesPage';
import LedgerBudgetsPage from '@/features/ledger/LedgerBudgetsPage';
import MorePage from '@/features/more/MorePage';
import BillsPage from '@/features/bills/BillsPage';
import BackupPage from '@/features/backup/BackupPage';
import RestorePage from '@/features/backup/RestorePage';
import PrivacyCenterPage from '@/features/privacy/PrivacyCenterPage';
const BackendScriptPage = lazy(() => import('@/features/help/BackendScriptPage'));
import ProfilePage from '@/features/more/ProfilePage';
import AppearancePage from '@/features/more/AppearancePage';
import PrivacyPolicyPage from '@/features/privacy/PrivacyPolicyPage';
import TermsPage from '@/features/privacy/TermsPage';
import DeleteAccountPage from '@/features/privacy/DeleteAccountPage';
import HelpPage from '@/features/help/HelpPage';

export const router = createBrowserRouter([
  { path: '/welcome', element: <GuestOnly><WelcomePage /></GuestOnly> },
  { path: '/sign-in', element: <GuestOnly><SignInPage /></GuestOnly> },
  { path: '/sign-up', element: <GuestOnly><SignUpPage /></GuestOnly> },
  { path: '/forgot-password', element: <GuestOnly><ForgotPasswordPage /></GuestOnly> },
  // Flag-gated at the route level: when a flag is off the entry point redirects instead of rendering the wizard.
  ...(FEATURE_FLAGS.createGroup ? [] : [{ path: '/create-group', element: <Navigate to="/welcome" replace /> }]),
  ...(FEATURE_FLAGS.personalLedger ? [] : [{ path: '/ledger-setup', element: <Navigate to="/" replace /> }]),
  // Task pages work signed out or in; when signed in they keep the app navigation around them.
  {
    element: <AppShell optional />,
    children: [
      { path: '/join', element: <JoinPage /> },
      ...(FEATURE_FLAGS.createGroup ? [{ path: '/create-group', element: <CreateGroupPage /> }] : []),
      ...(FEATURE_FLAGS.personalLedger ? [{ path: '/ledger-setup', element: <LedgerSetupPage /> }] : []),
      { path: '/restore', element: <RestorePage /> },
      { path: '/privacy', element: <PrivacyPolicyPage /> },
      { path: '/terms', element: <TermsPage /> },
      { path: '/delete-account', element: <DeleteAccountPage /> },
      { path: '/help', element: <HelpPage /> },
      { path: '/backend-script', element: <Suspense fallback={null}><BackendScriptPage /></Suspense> },
      { path: '/help/:topic', element: <HelpPage /> },
    ],
  },
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/groups', element: <GroupsPage /> },
      {
        path: '/groups/:backendId/:groupId',
        element: <GroupShell />,
        children: [
          { index: true, element: <Navigate to="balances" replace /> },
          { path: 'balances', element: <BalancesTab /> },
          { path: 'expenses', element: <ExpensesTab /> },
          { path: 'payments', element: <PaymentsTab /> },
          { path: 'members', element: <MembersTab /> },
          { path: 'settings', element: <SettingsTab /> },
        ],
      },
      { path: '/add', element: <AddPage /> },
      {
        path: '/ledger',
        element: FEATURE_FLAGS.personalLedger ? <LedgerHome /> : <Navigate to="/" replace />,
      },
      {
        path: '/ledger/:backendId/:groupId',
        element: FEATURE_FLAGS.personalLedger ? <LedgerShell /> : <Navigate to="/" replace />,
        children: [
          { index: true, element: <LedgerOverviewPage /> },
          { path: 'entries', element: <LedgerEntriesPage /> },
          { path: 'budgets', element: <LedgerBudgetsPage /> },
        ],
      },
      { path: '/more', element: <MorePage /> },
      { path: '/account', element: <AccountPage /> },
      {
        path: '/bills',
        element: FEATURE_FLAGS.personalLedger ? <BillsPage /> : <Navigate to="/" replace />,
      },
      { path: '/backup', element: <BackupPage /> },
      { path: '/privacy-center', element: <PrivacyCenterPage /> },
      { path: '/profile', element: <ProfilePage /> },
      { path: '/appearance', element: <AppearancePage /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
