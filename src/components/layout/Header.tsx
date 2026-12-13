import React from 'react';
import { Bell, LayoutDashboard, LogIn, MessageCircle, Shield, ShoppingBag, UserRound } from 'lucide-react';
import { AppTab } from '../../types';
import { APP_NAME, APP_TAGLINE } from '../../constants';
import { useAuth } from '../../context/AuthContext';

export interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  walletBalanceETB?: number;
}

export const Header: React.FC<HeaderProps> = ({ activeTab, onSelectTab }) => {
  const { user, isAuthenticated, openAuthModal, role } = useAuth();

  const actionClass = (tab: AppTab) =>
    `relative grid h-9 w-9 place-items-center rounded-xl border transition-colors cursor-pointer ${
      activeTab === tab
        ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
        : 'bg-[#172438] border-[#2b3b52] text-slate-300 hover:text-white hover:border-slate-500'
    }`;

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#26374e] bg-[#0d1726]/95 px-3 py-2.5 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('marketplace')}
          className="flex min-w-0 items-center gap-2 text-left"
          aria-label="BIRQ GEBEYA home"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-amber-400/35 bg-[#101a29] shadow-md shadow-amber-500/10">
            <img src="/birq-gebeya-mark.svg" alt="" className="h-full w-full object-contain p-0.5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-black leading-tight tracking-wide text-slate-50">{APP_NAME}</span>
            <span className="block truncate text-[8px] font-bold uppercase tracking-[0.15em] text-amber-300">{APP_TAGLINE}</span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" className={actionClass('community')} onClick={() => onSelectTab('community')} title="Inbox" aria-label="Inbox">
            <MessageCircle className="h-4 w-4" />
          </button>
          {isAuthenticated && (
            <button type="button" className={actionClass('order')} onClick={() => onSelectTab('order')} title="My orders" aria-label="My orders">
              <ShoppingBag className="h-4 w-4" />
            </button>
          )}
          <button type="button" className={actionClass('account')} onClick={() => onSelectTab('account')} title="Notifications and profile" aria-label="Notifications and profile">
            <Bell className="h-4 w-4" />
            {!user?.isVerified && isAuthenticated && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-amber-300" />}
          </button>
          {role === 'admin' && (
            <button type="button" className={actionClass('admin')} onClick={() => onSelectTab('admin')} title="Admin panel" aria-label="Admin panel">
              <Shield className="h-4 w-4" />
            </button>
          )}
          {isAuthenticated ? (
            <button type="button" className={actionClass('dashboard')} onClick={() => onSelectTab('dashboard')} title="Dashboard" aria-label="Dashboard">
              <LayoutDashboard className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('signin', 'Sign in to buy, sell, or manage orders.')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-3 text-[11px] font-black text-slate-950 shadow-md shadow-amber-500/15"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
