import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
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
  const [isSplashExiting, setIsSplashExiting] = useState(false);

  useEffect(() => {
    const exitTimer = window.setTimeout(() => setIsSplashExiting(true), 4500);
    const hideTimer = window.setTimeout(() => setShowStartupSplash(false), 5000);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  useEffect(() => {
    let flashTimer = 0;
    const handleButtonPress = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest('button, a, [role="button"], input[type="submit"], input[type="button"]');
      if (!control || (control instanceof HTMLButtonElement && control.disabled)) return;

      const pointer = event instanceof PointerEvent ? event : null;
      if (pointer) {
        document.body.style.setProperty('--eom-tap-x', pointer.clientX + 'px');
        document.body.style.setProperty('--eom-tap-y', pointer.clientY + 'px');
      }
      document.body.classList.remove('eom-tap-flash');
      void document.body.offsetWidth;
      document.body.classList.add('eom-tap-flash');
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => document.body.classList.remove('eom-tap-flash'), 420);
    };

    document.addEventListener('pointerdown', handleButtonPress, true);
    return () => {
      document.removeEventListener('pointerdown', handleButtonPress, true);
      window.clearTimeout(flashTimer);
      document.body.classList.remove('eom-tap-flash');
    };
  }, []);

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
                The Admin Control Center is strictly restricted to authorized Ethio Online Market Escrow Officers and Administrators (@AK_MARKET & @EXO_SMM).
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
    <div className={`eom-app-frame min-h-screen bg-[#05070A] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-950/40 via-[#05070A] to-[#05070A] text-slate-100 flex flex-col font-sans antialiased selection:bg-indigo-500/30 selection:text-indigo-200 ${showStartupSplash ? '' : 'eom-app-enter'}`}>
      {/* Top Header */}
      <Header
        activeTab={currentTab}
        onSelectTab={handleTabChange}
      />

      {/* Main Viewport Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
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

      {showStartupSplash && (
        <div className={`eom-startup-splash fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-[#05070A] px-6 ${isSplashExiting ? 'eom-startup-exiting' : ''}`} role="status" aria-live="polite" aria-label="Loading Ethio Online Market">
          <div className="eom-startup-content flex flex-col items-center gap-5 text-center">
            <div className="relative flex h-28 w-28 items-center justify-center">
              <span className="absolute inset-0 rounded-full border-[3px] border-indigo-400/20 border-t-amber-400 animate-spin" />
              <span className="absolute inset-[7px] rounded-full border border-sky-400/30" />
              <img src="/logo.jpg" alt="Ethio Online Market" className="h-20 w-20 rounded-2xl object-cover shadow-xl shadow-indigo-500/20" />
            </div>
            <div>
              <p className="text-lg font-black tracking-wide text-white">ኢትዮ ONLINE MARKET</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.28em] text-indigo-300">Loading Marketplace</p>
            </div>
          </div>
        </div>
      )}

      {/* Global Auth Modal */}
      <AuthModal />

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
