import React, { useState, useCallback, useEffect } from 'react';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Screen } from './types';

// Components
import WelcomeScreen from './components/WelcomeScreen';
import BankConnectionScreen from './components/BankConnectionScreen';
import AccountsScreen from './components/AccountsScreen';
import SettingsScreen from './components/SettingsScreen';
import FoundersPage from './components/FoundersPage';
import VerifyEmailScreen from './components/VerifyEmailScreen';
import ForgotPasswordScreen from './components/ForgotPasswordScreen';
import ResetPasswordScreen from './components/ResetPasswordScreen';
import ResendVerificationScreen from './components/ResendVerificationScreen';
import { Header, BottomNav } from './components/Layout';

// Screens
import GrowScreen from './components/GrowScreen';
import UnplannedScreen from './components/UnplannedScreen';
import MonthliesScreen from './components/MonthliesScreen';
import FixedScreen from './components/FixedScreen';
import IncomeScreen from './components/IncomeScreen';
import OthersScreen from './components/OthersScreen';

// Context
import { AuthProvider, useAuth } from './AuthContext';
import { AccountFilterProvider, useAccountFilter } from './contexts/AccountFilterContext';
import { MonthProvider } from './contexts/MonthContext';
import { PayslipUploadsProvider } from './contexts/PayslipUploadsContext';
import { GoogleOAuthProvider } from '@react-oauth/google';

// Config
import { API_BASE_URL } from './config/api';
import { queryClient } from './queryClient';

const AppContent: React.FC = () => {
  const { isLoggedIn, isAuthLoading, logout, token } = useAuth();
  const { needsReconnection } = useAccountFilter();
  const reactQueryClient = useQueryClient();
  const [reconnectionBannerDismissed, setReconnectionBannerDismissed] = useState(false);

  // Track if user has passed the bank connection screen (skipped OR connected)
  const [hasPassedBankScreen, setHasPassedBankScreen] = useState(() => {
    return localStorage.getItem('hasPassedBankScreen') === 'true';
  });

  // Track if user has actually connected a bank account (for data fetching)
  const [hasBankAccount, setHasBankAccount] = useState(() => {
    return localStorage.getItem('hasBankAccount') === 'true';
  });

  // Track if we're verifying bank connection status with backend
  const [isVerifyingBankStatus, setIsVerifyingBankStatus] = useState(false);

  const [activeScreen, setActiveScreen] = useState<Screen>(Screen.Grow);
  const [showAccounts, setShowAccounts] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [deleteAccountRequested, setDeleteAccountRequested] = useState(false);
  const [showFounders, setShowFounders] = useState(false);

  // Verify bank connection status with backend on login
  useEffect(() => {
    const verifyBankConnectionStatus = async () => {
      if (!isLoggedIn || !token || isAuthLoading) {
        return;
      }

      try {
        setIsVerifyingBankStatus(true);
        const response = await fetch(`${API_BASE_URL}/api/plaid/accounts`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });

        if (!response.ok) {
          console.error('Failed to verify bank connection status');
          return;
        }

        const data = await response.json();
        const hasConnectedAccounts = data.accounts && data.accounts.length > 0;

        console.log('Bank connection verification:', {
          accountsFound: data.accounts?.length || 0,
          hasConnectedAccounts,
          localStorageHasBankAccount: localStorage.getItem('hasBankAccount'),
        });

        // Sync frontend state with backend reality
        if (hasConnectedAccounts) {
          // User has accounts in backend - ensure frontend reflects this
          if (!hasBankAccount) {
            console.log('Syncing: Backend has accounts, updating frontend state');
            setHasBankAccount(true);
            setHasPassedBankScreen(true);
            localStorage.setItem('hasBankAccount', 'true');
            localStorage.setItem('hasPassedBankScreen', 'true');
          }
        } else {
          // User has no accounts in backend - reset frontend state
          if (hasBankAccount) {
            console.log('Syncing: Backend has no accounts, resetting frontend state');
            setHasBankAccount(false);
            localStorage.setItem('hasBankAccount', 'false');
          }
        }
      } catch (err) {
        console.error('Error verifying bank connection status:', err);
      } finally {
        setIsVerifyingBankStatus(false);
      }
    };

    verifyBankConnectionStatus();
  }, [isLoggedIn, token, isAuthLoading]);

  // User actually connected a bank
  const handleBankConnectionComplete = useCallback(() => {
    setHasPassedBankScreen(true);
    setHasBankAccount(true);
    localStorage.setItem('hasPassedBankScreen', 'true');
    localStorage.setItem('hasBankAccount', 'true');
  }, []);

  // User skipped bank connection - pass screen but no bank data
  const handleSkipBankConnection = useCallback(() => {
    setHasPassedBankScreen(true);
    localStorage.setItem('hasPassedBankScreen', 'true');
    // hasBankAccount stays false - don't fetch data
  }, []);

  // User wants to connect bank from dashboard
  const handleConnectBank = useCallback(() => {
    setHasPassedBankScreen(false);
    localStorage.setItem('hasPassedBankScreen', 'false');
  }, []);

  const handleSignOut = useCallback(() => {
    logout();
    // Cached figures outlive the component tree, so they'd otherwise still be
    // in memory when the next user signs in.
    reactQueryClient.clear();
    setHasPassedBankScreen(false);
    setHasBankAccount(false);
    localStorage.removeItem('hasPassedBankScreen');
    localStorage.removeItem('hasBankAccount');
  }, [logout, reactQueryClient]);

  const handleShowAccounts = useCallback(() => {
    setShowAccounts(true);
  }, []);

  const handleBackFromAccounts = useCallback(() => {
    setShowAccounts(false);
  }, []);

  const handleShowSettings = useCallback(() => {
    setShowSettings(true);
  }, []);

  const handleBackFromSettings = useCallback(() => {
    setShowSettings(false);
  }, []);

  const handleDeleteAccountFromSettings = useCallback(() => {
    setShowSettings(false);
    setDeleteAccountRequested(true);
  }, []);

  const handleDeleteAccountHandled = useCallback(() => {
    setDeleteAccountRequested(false);
  }, []);

  const handleShowFounders = useCallback(() => {
    setShowFounders(true);
  }, []);

  const handleBackFromFounders = useCallback(() => {
    setShowFounders(false);
  }, []);

  const renderScreen = () => {
    switch (activeScreen) {
      case Screen.Grow:
        return <GrowScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
      case Screen.Unplanned:
        return <UnplannedScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
      case Screen.Monthlies:
        return <MonthliesScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
      case Screen.Fixed:
        return <FixedScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
      case Screen.Others:
        return <OthersScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
      case Screen.Income:
        return <IncomeScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
      default:
        return <GrowScreen hasBankAccount={hasBankAccount} onConnectBank={handleConnectBank} />;
    }
  };

  if (showFounders) {
    return <FoundersPage onBack={handleBackFromFounders} />;
  }

  // Show loading while checking auth state or verifying bank connection
  if (isAuthLoading || isVerifyingBankStatus) {
    return (
      <div className="bg-slate-50 min-h-screen min-h-dvh w-full flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto mb-4"></div>
          <p className="text-slate-600">{isVerifyingBankStatus ? 'Checking accounts...' : 'Loading...'}</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return <WelcomeScreen onShowFounders={handleShowFounders} />;
  }

  if (!hasPassedBankScreen) {
    return (
      <BankConnectionScreen
        onConnectionComplete={handleBankConnectionComplete}
        onSkip={handleSkipBankConnection}
      />
    );
  }

  if (showAccounts) {
    return <AccountsScreen onBack={handleBackFromAccounts} />;
  }

  if (showSettings) {
    return <SettingsScreen onBack={handleBackFromSettings} onDeleteAccount={handleDeleteAccountFromSettings} onSignOut={handleSignOut} />;
  }

  return (
    <div className="bg-slate-50 min-h-screen min-h-dvh w-full overflow-x-hidden font-sans text-slate-800">
      <div className="max-w-md mx-auto bg-slate-50">
        <Header onSignOut={handleSignOut} onShowAccounts={handleShowAccounts} onShowSettings={handleShowSettings} deleteAccountRequested={deleteAccountRequested} onDeleteAccountHandled={handleDeleteAccountHandled} />
        {needsReconnection.length > 0 && !reconnectionBannerDismissed && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
            <div className="max-w-md mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <svg className="w-4 h-4 text-amber-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span className="text-amber-800 text-sm font-medium truncate">
                  {needsReconnection.length === 1
                    ? `${needsReconnection[0].institution_name} needs reconnection`
                    : `${needsReconnection.length} banks need reconnection`}
                </span>
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <button
                  onClick={handleShowAccounts}
                  className="text-amber-700 hover:text-amber-900 text-sm font-semibold"
                >
                  Fix now
                </button>
                <button
                  onClick={() => setReconnectionBannerDismissed(true)}
                  className="text-amber-500 hover:text-amber-700"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        )}
        <main className="p-4 pb-24">
          {renderScreen()}
        </main>
        <BottomNav activeScreen={activeScreen} setActiveScreen={setActiveScreen} />
      </div>
    </div>
  );
};

export default function App() {
  const pathname = window.location.pathname;

  // Handle standalone auth pages (no AuthProvider needed)
  if (pathname === '/verify-email') {
    return <VerifyEmailScreen />;
  }

  if (pathname === '/forgot-password') {
    return <ForgotPasswordScreen />;
  }

  if (pathname === '/reset-password') {
    return <ResetPasswordScreen />;
  }

  if (pathname === '/resend-verification') {
    return <ResendVerificationScreen />;
  }

  return (
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || ''}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AccountFilterProvider>
            <MonthProvider>
              <PayslipUploadsProvider>
                <AppContent />
              </PayslipUploadsProvider>
            </MonthProvider>
          </AccountFilterProvider>
        </AuthProvider>
      </QueryClientProvider>
    </GoogleOAuthProvider>
  );
}
