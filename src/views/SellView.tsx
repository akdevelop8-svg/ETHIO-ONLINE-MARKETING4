import { apiClient } from "../api/client";
import React, { useState, useEffect } from 'react';
import { 
  Store, 
  CheckCircle2 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Listing, User, Transaction } from '../types';
import { SellerListingsView } from '../components/seller/SellerListingsView';
import { CreateListingModal } from '../components/seller/CreateListingModal';
import { SellerPayoutModal } from '../components/seller/SellerPayoutModal';
import { Button } from '../components/common/Button';

export const SellView: React.FC = () => {
  const { user, requireAuth } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);

  const loadSellerData = async () => {
    if (!user) return;
    try {
      const [userListings, userTransactions] = await Promise.all([
        apiClient.get<Listing[]>('/listings/seller'),
        apiClient.get<Transaction[]>('/transactions')
      ]);
      const completed = userTransactions.filter((t) => t.sellerId === user.id && t.status === 'COMPLETED');
      const locked = userTransactions.filter((t) => t.sellerId === user.id && (t.status === 'PAYMENT_VERIFIED' || t.status === 'PAYMENT_SUBMITTED'));
      setListings(userListings);
      setAnalytics({
        availableBalanceETB: Number(user.walletBalanceETB || 0),
        lockedBalanceETB: locked.reduce((sum, t) => sum + t.sellerPayoutETB, 0),
        totalSalesETB: completed.reduce((sum, t) => sum + t.amountETB, 0),
        completedOrdersCount: completed.length,
        activeListingsCount: userListings.filter((l) => l.status === 'ACTIVE' && l.moderationStatus === 'APPROVED').length
      });
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadSellerData();
  }, [user]);

  if (!user) {
    return (
      <div className="p-8 text-center space-y-4 max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center mx-auto">
          <Store className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-slate-100">Sign In to Sell Channels</h3>
        <p className="text-xs text-slate-400">
          List your YouTube, Instagram, TikTok, Telegram, or Facebook account through the EOM review and escrow process.
        </p>
        <Button
          variant="primary"
          size="md"
          onClick={() => requireAuth('Sign in to list and sell channels.', () => {})}
        >
          Sign In / Register
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24 text-left max-w-xl mx-auto">
      {analytics?.availableBalanceETB > 0 && (
        <div className="flex justify-end">
          <Button variant="success" size="sm" onClick={() => setIsPayoutModalOpen(true)}>
            Request Payout
          </Button>
        </div>
      )}

      {/* Seller Listings Management */}
      <SellerListingsView
        listings={listings}
        currentUser={user}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onListingUpdated={() => loadSellerData()}
      />

      {/* Historical Sales */}
      <div className="mt-8">
        <h3 className="text-sm font-bold text-slate-100 mb-4 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          Completed Historical Sales
        </h3>
        <div className="space-y-3">
          {listings.filter(l => l.status === 'SOLD' || l.status === 'SOLD_OUT').length === 0 ? (
            <div className="p-4 rounded-xl border border-slate-800 bg-[#121824] text-center text-xs text-slate-400">
              No completed sales yet.
            </div>
          ) : (
            listings.filter(l => l.status === 'SOLD' || l.status === 'SOLD_OUT').map(soldListing => (
              <div key={soldListing.id} className="p-3.5 rounded-xl border border-slate-800 bg-[#121824] flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-200">{soldListing.title}</h4>
                  <p className="text-[10px] text-slate-500 mt-0.5">{soldListing.platform} • {soldListing.handle}</p>
                </div>
                <span className="text-[10px] text-slate-500">Sold</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modals */}
      {isCreateModalOpen && (
        <CreateListingModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onListingCreated={() => {
            loadSellerData();
            setIsCreateModalOpen(false);
          }}
        />
      )}

      {isPayoutModalOpen && (
        <SellerPayoutModal
          isOpen={isPayoutModalOpen}
          onClose={() => setIsPayoutModalOpen(false)}
          currentUser={user}
          availableBalanceETB={analytics?.availableBalanceETB || 0}
          onPayoutRequested={() => {
            loadSellerData();
            setIsPayoutModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
