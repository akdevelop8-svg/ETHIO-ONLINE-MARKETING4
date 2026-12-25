import React, { useEffect, useState } from 'react';
import { PartyPopper, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/common/Toast';
import { Header } from './components/layout/Header';
import { BottomNav } from './components/layout/BottomNav';
import { Footer } from './components/layout/Footer';
import { AiAssistant } from './components/common/AiAssistant';
import { Button } from './components/common/Button';
import { AuthModal } from './components/auth/AuthModal';
import { AdminSupportModal } from './components/common/AdminSupportModal';
import { BuyerPaymentModal } from './components/transactions/BuyerPaymentModal';
import { MarketplaceView } from './views/MarketplaceView';
import { CommunityView } from './views/CommunityView';
import { DashboardView } from './views/DashboardView';
import { OrderView } from './views/OrderView';
import { SellView } from './views/SellView';
import { AccountView } from './views/AccountView';
import { AdminPortalView } from './views/AdminPortalView';
import { Order, Transaction, AppTab } from './types';
import { apiClient } from './api/client';

const MainApp: React.FC = () => {
  const { user, isAuthenticated, openAuthModal } = useAuth();
  const [currentTab, setCurrentTab] = useState<AppTab>('marketplace');
  const [isAdminSupportOpen, setIsAdminSupportOpen] = useState(false);
  const [activePaymentOrder, setActivePaymentOrder] = useState<Order | null>(null);
  const [activePaymentTx, setActivePaymentTx] = useState<Transaction | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [showStartupSplash, setShowStartupSplash] = useState(true);
  const [showRegistrationCelebration, setShowRegistrationCelebration] = useState(false);

  // Display the logo loader once per full page visit, not on tab changes or scroll.
  useEffect(() => {
    const timer = window.setTimeout(() => setShowStartupSplash(false), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!showRegistrationCelebration) return;
    const timer = window.setTimeout(() => setShowRegistrationCelebration(false), 2800);
    return () => window.clearTimeout(timer);
  }, [showRegistrationCelebration]);

  useEffect(() => {
    let active = true;
    const refreshSiteStatus = async () => {
      try {
        const status = await apiClient.get<{ maintenanceMode: boolean }>('/site-status');
        if (active) setMaintenanceMode(Boolean(status.maintenanceMode));
      } catch (error) {
        console.warn('Could not refresh EOM site status:', error);
      }
    };
    refreshSiteStatus();
    const interval = window.setInterval(refreshSiteStatus, 30000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  const handleTabChange = (tab: AppTab) => {
    if (!isAuthenticated && tab !== 'marketplace') {
      openAuthModal('signin', `Please sign in to access ${tab}`);
      return;
    }
    setCurrentTab(tab);
  };

  const handleOrderCreated = async (order: Order) => {
    // Fetch the server-created transaction. Never read transaction state from a browser-local service.
    try {
      const tx = await apiClient.get<Transaction>(`/transactions/order/${order.id}`);
      if (!tx) throw new Error('Escrow transaction was not created for this order.');
      setActivePaymentOrder(order);
      setActivePaymentTx(tx);
      setCurrentTab('order');
    } catch (error) {
      console.error('Failed to load the escrow transaction after order creation:', error);
      setActivePaymentOrder(null);
      setActivePaymentTx(null);
      setCurrentTab('order');
    }
  };

  const renderActiveView = () => {
    switch (currentTab) {
      case 'marketplace':
        return <MarketplaceView onOrderCreated={handleOrderCreated} />;
      case 'community':
        return <CommunityView />;
      case 'dashboard':
        return isAuthenticated ? <DashboardView onNavigateToTab={setCurrentTab} /> : <MarketplaceView onOrderCreated={handleOrderCreated} />;
      case 'order':
        return isAuthenticated ? <OrderView /> : <MarketplaceView onOrderCreated={handleOrderCreated} />;
      case 'sell':
        return isAuthenticated ? <SellView /> : <MarketplaceView onOrderCreated={handleOrderCreated} />;
      case 'account':
        return isAuthenticated ? (
          <AccountView
            onOpenAdminSupport={() => setIsAdminSupportOpen(true)}
            onNavigateToTab={setCurrentTab}
          />
        ) : <MarketplaceView onOrderCreated={handleOrderCreated} />;
      case 'admin':
        if (user?.role !== 'ADMIN' && user?.authRole !== 'admin') {
          return (
            <div className="p-8 text-center space-y-4 max-w-md mx-auto my-12 bg-[#121824] border border-rose-500/30 rounded-3xl">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-100">Access Restricted</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                The Admin Control Center is available to authorized EOM administrators. All administrators have equal access.
              </p>
              <Button variant="secondary" size="md" onClick={() => setCurrentTab('marketplace')}>
                Return to Marketplace
              </Button>
            </div>
          );
        }
        return <AdminPortalView />;
      default:
        return <MarketplaceView onOrderCreated={handleOrderCreated} />;
    }
  };

  return (
    <div className="eom-app-frame min-h-[100dvh] min-h-screen w-full min-w-0 overflow-x-hidden bg-white text-slate-900 flex flex-col font-sans antialiased selection:bg-amber-400/30 selection:text-amber-950">
      {/* Top Header */}
      <Header
        activeTab={currentTab}
        onSelectTab={handleTabChange}
      />

      {/* Main Viewport Container */}
      <main className="eom-main-content flex-1 w-full min-w-0 max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {maintenanceMode && user?.role !== 'ADMIN' && user?.authRole !== 'admin' ? (
          <div className="mx-auto max-w-xl rounded-3xl border border-amber-500/25 bg-[#101827] p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-300"><ShieldAlert className="h-7 w-7" /></div>
            <h2 className="text-lg font-black text-slate-100">Website Temporarily Paused</h2>
            <p className="text-sm text-slate-400">EOM is temporarily unavailable while the administrator performs maintenance. Please try again later.</p>
            {!isAuthenticated && <Button variant="secondary" size="md" onClick={() => openAuthModal('signin', 'Sign in to access administrator controls.')}>Administrator Sign In</Button>}
          </div>
        ) : renderActiveView()}
      </main>

      {/* Desktop / Global Footer */}
      <Footer onNavigate={handleTabChange} onOpenAdminSupport={() => setIsAdminSupportOpen(true)} />

      {/* Mobile Bottom Navigation */}
      <BottomNav
        activeTab={currentTab}
        onSelectTab={handleTabChange}
      />

      <AiAssistant />

      {/* Global Auth Modal */}
      <AuthModal onRegistrationSuccess={() => setShowRegistrationCelebration(true)} />

      {showRegistrationCelebration && (
        <div className="eom-registration-celebration" role="status" aria-live="polite">
          <div className="eom-confetti-layer" aria-hidden="true">
            {Array.from({ length: 42 }, (_, index) => (
              <span
                key={index}
                className="eom-confetti-piece"
                style={{
                  left: `${(index * 37) % 100}%`,
                  animationDelay: `${(index % 8) * 35}ms`,
                  '--eom-confetti-drift': `${((index * 31) % 72) - 36}vw`
                } as React.CSSProperties}
              />
            ))}
          </div>
          <div className="eom-celebration-card">
            <div className="eom-celebration-icon">
              <PartyPopper className="h-8 w-8" />
            </div>
            <p className="text-lg font-black text-[#171717]">Account Created Successfully!</p>
            <p className="mt-1 text-sm text-[#55585d]">Welcome to Ethio Online Market.</p>
          </div>
        </div>
      )}

      {/* Admin Escrow Support & Bank Info Modal */}
      <AdminSupportModal
        isOpen={isAdminSupportOpen}
        onClose={() => setIsAdminSupportOpen(false)}
      />

      {/* Quick Buyer Payment Deposit Modal */}
      {activePaymentOrder && activePaymentTx && (
        <BuyerPaymentModal
          isOpen={Boolean(activePaymentOrder)}
          onClose={() => {
            setActivePaymentOrder(null);
            setActivePaymentTx(null);
          }}
          transaction={activePaymentTx!}
          onPaymentSubmitted={() => {
            setActivePaymentOrder(null);
            setActivePaymentTx(null);
          }}
        />
      )}

      {showStartupSplash && (
        <div
          className="fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center eom-startup-splash bg-white px-6"
          role="status"
          aria-live="polite"
          aria-label="Loading Ethio Online Market"
        >
          <div className="flex flex-col items-center gap-5 text-center">
            <div className="relative flex h-28 w-28 items-center justify-center">
              <span className="absolute inset-0 rounded-full border-[3px] border-amber-300/20 border-t-amber-400 animate-spin" />
              <span className="absolute inset-[7px] rounded-full border border-amber-200/25" />
              <img
                src="/logo.jpg"
                alt="Ethio Online Market"
                className="h-20 w-20 rounded-2xl object-cover shadow-xl shadow-amber-500/15"
              />
            </div>
            <div>
              <p className="eom-loader-title text-lg font-black tracking-wide text-[#171717]">ኢትዮ ONLINE MARKET</p>
              <p className="mt-1 eom-loader-caption text-[10px] font-bold uppercase tracking-[0.28em] text-[#94691f]">Loading Marketplace</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <MainApp />
      </AuthProvider>
    </ToastProvider>
  );
}
