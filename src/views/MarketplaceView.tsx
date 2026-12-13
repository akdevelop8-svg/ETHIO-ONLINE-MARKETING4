import { apiClient } from "../api/client";
import React, { useState, useEffect } from 'react';
import { ShieldCheck, Sparkles, Store } from 'lucide-react';
import { Listing, MarketplaceFilters, Order } from '../types';
import { ListingCard } from '../components/marketplace/ListingCard';
import { ListingDetailModal } from '../components/marketplace/ListingDetailModal';
import { CreateOrderModal } from '../components/marketplace/CreateOrderModal';
import { MarketplaceFilterBar } from '../components/marketplace/MarketplaceFilterBar';
import { EmptyState } from '../components/common/StateViews';
import { buyerService } from '../services/buyer/buyerService';
import { useAuth } from '../context/AuthContext';

export interface MarketplaceViewProps {
  onOrderCreated: (order: Order) => void;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({ onOrderCreated }) => {
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedListingForDetail, setSelectedListingForDetail] = useState<Listing | null>(null);
  const [selectedListingForOrder, setSelectedListingForOrder] = useState<Listing | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [commissionRate, setCommissionRate] = useState(5);
  const [filters, setFilters] = useState<MarketplaceFilters>({
    platform: 'all',
    category: 'all',
    searchKeyword: '',
    sortBy: 'popular'
  });

  const loadMarketplace = async () => {
    try {
      const list = await apiClient.get<Listing[]>('/listings');
      const supportedListings = list.filter((item) => ['facebook', 'telegram', 'tiktok', 'youtube'].includes(item.platform));
      let filtered = supportedListings;
      if (filters.platform && filters.platform !== 'all') filtered = filtered.filter((item) => item.platform === filters.platform);
      if (filters.category && filters.category !== 'all' && filters.category !== 'All') filtered = filtered.filter((item) => item.category === filters.category);
      if (filters.searchKeyword?.trim()) {
        const q = filters.searchKeyword.toLowerCase().trim();
        filtered = filtered.filter((item) => item.title.toLowerCase().includes(q) || item.handle.toLowerCase().includes(q) || item.description.toLowerCase().includes(q) || item.category.toLowerCase().includes(q));
      }
      if (filters.sortBy === 'price_asc') filtered = [...filtered].sort((a, b) => a.priceETB - b.priceETB);
      else if (filters.sortBy === 'price_desc') filtered = [...filtered].sort((a, b) => b.priceETB - a.priceETB);
      else if (filters.sortBy === 'newest') filtered = [...filtered].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      else if (filters.sortBy === 'followers_desc') filtered = [...filtered].sort((a, b) => b.followersCount - a.followersCount);
      setListings(filtered);
      setCategories(Array.from(new Set(supportedListings.map((item) => item.category).filter(Boolean))));
      if (user) setFavorites(buyerService.getFavoriteListingIds(user.id));
      else setFavorites([]);
    } catch (err) {
      console.error('Failed to load marketplace listings', err);
      setListings([]);
      setCategories([]);
    }
  };

  useEffect(() => {
    loadMarketplace();
  }, [filters, user]);

  useEffect(() => {
    let active = true;
    apiClient.get<{ percentage: number }>('/admin/commission')
      .then((settings) => { if (active && Number.isFinite(settings?.percentage)) setCommissionRate(settings.percentage); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const handleFilterChange = (updated: Partial<MarketplaceFilters>) => {
    setFilters((prev) => ({ ...prev, ...updated }));
  };

  const handleToggleFavorite = (listingId: string) => {
    if (!user) return;
    buyerService.toggleFavorite(user.id, listingId);
    setFavorites(buyerService.getFavoriteListingIds(user.id));
  };

  return (
    <div className="mx-auto w-full max-w-xl space-y-3.5 pb-24 text-left">
      <section className="overflow-hidden rounded-2xl border border-[#2c3c53] bg-gradient-to-br from-[#15243a] via-[#101c2e] to-[#0d1726] p-3.5 shadow-lg shadow-black/10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-amber-300">
              <Store className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-white">Listing Channel</h2>
              <p className="text-[10px] leading-relaxed text-slate-400">Browse verified Facebook, Telegram, TikTok and YouTube listings.</p>
            </div>
          </div>
          <span className="shrink-0 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-emerald-300">Live Listings</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/5 pt-2.5">
          <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">Order-specific payments · reviewed before status updates</span>
          </span>
          <span className="shrink-0 text-[10px] font-bold text-amber-300">Fee {commissionRate}%</span>
        </div>
      </section>

      <MarketplaceFilterBar filters={filters} onFilterChange={handleFilterChange} categories={categories} />

      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 className="flex items-center gap-2 text-sm font-black text-slate-100">
          <Sparkles className="h-4 w-4 text-amber-300" />
          Available Channels
        </h3>
        <span className="rounded-lg bg-[#172438] px-2 py-1 text-[10px] font-semibold text-slate-400">{listings.length} listings</span>
      </div>

      {listings.length === 0 ? (
        <EmptyState
          title="No channels found"
          description="Try changing your search terms or selecting a different platform."
          actionText="Clear Filters"
          onAction={() => setFilters({ platform: 'all', category: 'all', searchKeyword: '', sortBy: 'popular' })}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {listings.map((listing, index) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              index={index}
              onSelect={(l) => setSelectedListingForDetail(l)}
              onToggleFavorite={user ? handleToggleFavorite : undefined}
              isFavorite={favorites.includes(listing.id)}
            />
          ))}
        </div>
      )}

      {selectedListingForDetail && (
        <ListingDetailModal
          isOpen={Boolean(selectedListingForDetail)}
          onClose={() => setSelectedListingForDetail(null)}
          listing={selectedListingForDetail}
          onInitiateBuy={(l) => {
            setSelectedListingForDetail(null);
            setSelectedListingForOrder(l);
          }}
        />
      )}

      {selectedListingForOrder && (
        <CreateOrderModal
          isOpen={Boolean(selectedListingForOrder)}
          onClose={() => setSelectedListingForOrder(null)}
          listing={selectedListingForOrder}
          onOrderCreated={(order) => {
            setSelectedListingForOrder(null);
            onOrderCreated(order);
          }}
        />
      )}
    </div>
  );
};
