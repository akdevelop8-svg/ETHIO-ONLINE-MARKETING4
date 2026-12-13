import { apiClient } from "../api/client";
import React, { useState, useEffect } from 'react';
import { 
  Store, 
  ShieldCheck, 
  Send, 
  Sparkles, 
  SlidersHorizontal 
} from 'lucide-react';
import { Listing, MarketplaceFilters, Order } from '../types';
import { ListingCard } from '../components/marketplace/ListingCard';
import { ListingDetailModal } from '../components/marketplace/ListingDetailModal';
import { CreateOrderModal } from '../components/marketplace/CreateOrderModal';
import { MarketplaceFilterBar } from '../components/marketplace/MarketplaceFilterBar';
import { EmptyState, LoadingState } from '../components/common/StateViews';
import { buyerService } from '../services/buyer/buyerService';
import { useAuth } from '../context/AuthContext';

export interface MarketplaceViewProps {
  onOrderCreated: (order: Order) => void;
  showFavoritesOnly?: boolean;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({ onOrderCreated, showFavoritesOnly = false }) => {
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedListingForDetail, setSelectedListingForDetail] = useState<Listing | null>(null);
  const [selectedListingForOrder, setSelectedListingForOrder] = useState<Listing | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [filters, setFilters] = useState<MarketplaceFilters>({
    platform: 'all',
    category: 'all',
    searchKeyword: '',
    sortBy: 'popular'
  });

  const loadMarketplace = async () => {
    try {
      const list = await apiClient.get<Listing[]>('/listings');
      let filtered = list.filter((item) => ['facebook', 'telegram', 'tiktok', 'youtube'].includes(item.platform));
      const savedIds = user ? buyerService.getFavoriteListingIds(user.id) : [];
      if (showFavoritesOnly) filtered = filtered.filter((item) => savedIds.includes(item.id));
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
      setCategories(Array.from(new Set(list.map((item) => item.category).filter(Boolean))));
      setFavorites(savedIds);
    } catch (err) {
      console.error('Failed to load marketplace listings', err);
      setListings([]);
      setCategories([]);
    }
  };

  useEffect(() => {
    loadMarketplace();
  }, [filters, user, showFavoritesOnly]);

  const handleFilterChange = (updated: Partial<MarketplaceFilters>) => {
    setFilters((prev) => ({ ...prev, ...updated }));
  };

  const handleToggleFavorite = (listingId: string) => {
    if (!user) return;
    buyerService.toggleFavorite(user.id, listingId);
    setFavorites(buyerService.getFavoriteListingIds(user.id));
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 pb-24 text-left">
      {/* BIRQ GEBEYA marketplace identity */}
      <section className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-[#0c1718] p-4 shadow-lg shadow-black/20 sm:p-5">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative flex items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-gradient-to-br from-emerald-900 to-[#111b18] p-1"><img src="/logo.svg" alt="" className="h-full w-full object-contain" /></div>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-black tracking-tight text-slate-50 sm:text-lg">BIRQ GEBEYA</h2><span className="rounded-md border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-300">Marketplace</span></div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400 sm:text-xs">Discover social media channels, compare their audience, and place an order with a clear handover process.</p></div></div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-emerald-900/60 pt-3 text-[10px] font-semibold text-slate-400"><span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Listing review</span><span className="inline-flex items-center gap-1.5"><Store className="h-3.5 w-3.5 text-amber-400" /> Order-based checkout</span><span className="font-mono text-amber-300">25% platform fee</span></div>
      </section>

      {/* Filter and Search Bar */}
      <MarketplaceFilterBar
        filters={filters}
        onFilterChange={handleFilterChange}
        categories={categories}
      />

      {/* Listings Grid */}
      {listings.length === 0 ? (
        <EmptyState
          title={showFavoritesOnly ? 'No saved listings yet' : 'No channels found'}
          description={showFavoritesOnly ? 'Tap the heart on a marketplace card to save it here.' : 'Try changing your search terms or selecting a different platform.'}
          actionText="Clear Filters"
          onAction={() =>
            setFilters({
              platform: 'all',
              category: 'all',
              searchKeyword: '',
              sortBy: 'popular'
            })
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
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

      {/* Modals */}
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
