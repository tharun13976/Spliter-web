import { createBrowserRouter, Navigate } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { AppShell } from '@/ui/AppShell';
import WelcomePage from '@/features/auth/WelcomePage';
import SignInPage from '@/features/auth/SignInPage';
import SignUpPage from '@/features/auth/SignUpPage';
import ForgotPasswordPage from '@/features/auth/ForgotPasswordPage';
import AccountPage from '@/features/account/AccountPage';
import HomePage from '@/features/home/HomePage';
import AddPage from '@/features/home/AddPage';
import GroupsPage from '@/features/groups/GroupsPage';
import CreateGroupPage from '@/features/groups/CreateGroupPage';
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
import PrivacyPolicyPage from '@/features/privacy/PrivacyPolicyPage';
import TermsPage from '@/features/privacy/TermsPage';
import DeleteAccountPage from '@/features/privacy/DeleteAccountPage';
import HelpPage from '@/features/help/HelpPage';

export const router = createBrowserRouter([
  { path: '/welcome', element: <WelcomePage /> },
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/sign-up', element: <SignUpPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  {
    path: '/create-group',
    // Flag-gated at the route level: when createGroup is disabled, the
    // entry point redirects instead of rendering the wizard.
    element: FEATURE_FLAGS.createGroup ? <CreateGroupPage /> : <Navigate to="/welcome" replace />,
  },
  {
    path: '/ledger-setup',
    element: FEATURE_FLAGS.personalLedger ? <LedgerSetupPage /> : <Navigate to="/" replace />,
  },
  { path: '/restore', element: <RestorePage /> },
  { path: '/privacy', element: <PrivacyPolicyPage /> },
  { path: '/terms', element: <TermsPage /> },
  { path: '/delete-account', element: <DeleteAccountPage /> },
  { path: '/help', element: <HelpPage /> },
  { path: '/help/:topic', element: <HelpPage /> },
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
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
