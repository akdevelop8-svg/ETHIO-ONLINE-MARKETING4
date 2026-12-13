import React from 'react';
import { Grid2X2, Home, MessageCircle, Plus, UserRound } from 'lucide-react';
import { AppTab } from '../../types';
import { useAuth } from '../../context/AuthContext';

export interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  const { requireAuth } = useAuth();

  const openSell = () => requireAuth('Sign in to manage your channels and list a new one.', () => onSelectTab('sell'));
  const itemClass = (active: boolean) =>
    `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 transition-colors ${
      active ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'
    }`;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#26374e] bg-[#0c1625]/96 px-2 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-10px_30px_rgba(0,0,0,0.22)] backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-xl items-end justify-between">
        <button type="button" onClick={() => onSelectTab('marketplace')} className={itemClass(activeTab === 'marketplace')}>
          <Home className="h-5 w-5" />
          <span className="text-[9px] font-semibold">Home</span>
        </button>
        <button type="button" onClick={openSell} className={itemClass(activeTab === 'sell')}>
          <Grid2X2 className="h-5 w-5" />
          <span className="text-[9px] font-semibold">Channels</span>
        </button>
        <div className="-mt-5 flex flex-1 flex-col items-center justify-center">
          <button type="button" onClick={openSell} aria-label="Create a channel listing" title="Create a listing" className="grid h-12 w-12 place-items-center rounded-full border-4 border-[#0c1625] bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 shadow-lg shadow-amber-500/25 transition-transform active:scale-95">
            <Plus className="h-6 w-6 stroke-[3]" />
          </button>
          <span className="mt-0.5 text-[9px] font-bold text-amber-300">Sell</span>
        </div>
        <button type="button" onClick={() => onSelectTab('community')} className={itemClass(activeTab === 'community')}>
          <MessageCircle className="h-5 w-5" />
          <span className="text-[9px] font-semibold">Inbox</span>
        </button>
        <button type="button" onClick={() => onSelectTab('account')} className={itemClass(activeTab === 'account')}>
          <UserRound className="h-5 w-5" />
          <span className="text-[9px] font-semibold">Profile</span>
        </button>
      </div>
    </nav>
  );
};
