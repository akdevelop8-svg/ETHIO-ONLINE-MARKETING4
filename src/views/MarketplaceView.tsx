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
  const [filters, setFilters] = useState<MarketplaceFilters>({
    platform: 'all',
    category: 'all',
    searchKeyword: '',
    sortBy: 'popular'
  });

  const loadMarketplace = async () => {
    try {
      const list = await apiClient.get<Listing[]>('/listings');
      let filtered = list;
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
      if (user) {
        const savedIds = await apiClient.get<string[]>('/favorites');
        setFavorites(Array.isArray(savedIds) ? savedIds : []);
      } else setFavorites([]);
    } catch (err) {
      console.error('Failed to load marketplace listings', err);
      setListings([]);
      setCategories([]);
    }
  };

  useEffect(() => {
    loadMarketplace();
  }, [filters, user]);

  const handleFilterChange = (updated: Partial<MarketplaceFilters>) => {
    setFilters((prev) => ({ ...prev, ...updated }));
  };

  const handleToggleFavorite = async (listingId: string) => {
    if (!user) return;
    try {
      const result = await apiClient.post<{ favorites: string[] }>(`/favorites/${listingId}/toggle`, {});
      setFavorites(result.favorites || []);
    } catch (err) {
      console.error('Could not update saved channels:', err);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 pb-24 text-left">
      {/* EOM brand banner */}
      <div className="relative isolate overflow-hidden rounded-3xl border border-amber-400/25 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.42)] group sm:p-8">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,#11100d_0%,#090909_55%,#171207_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(217,164,65,0.17),_transparent_64%)]" />
        <div className="absolute -bottom-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-amber-500/10 blur-[100px]" />

        <div className="relative z-10 flex flex-col items-center justify-center gap-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-400/15 to-yellow-100/5 text-amber-300 shadow-inner shadow-amber-500/10 transition-transform duration-500 group-hover:scale-105">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <div className="flex w-full flex-col items-center gap-2">
            <h3 className="text-xl font-black tracking-tight text-amber-50 sm:text-2xl">
              ኢትዮ ONLINE MARKET
            </h3>
            <span className="rounded-lg border border-amber-300/20 bg-gradient-to-r from-amber-400 to-yellow-300 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#211707] shadow-lg shadow-amber-500/15">
              Payment Review
            </span>
            <p className="mx-auto max-w-xl pt-1 text-center text-xs font-medium leading-relaxed text-slate-300 sm:text-sm">
              Payments are reviewed before transfer. Orders complete after buyer confirmation.
            </p>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-amber-400/15 bg-amber-400/[0.06] px-3 py-1.5 sm:inline-flex">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Market Fee</span>
            <span className="font-mono text-sm font-black text-amber-300">25% Locked</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <MarketplaceFilterBar
        filters={filters}
        onFilterChange={handleFilterChange}
        categories={categories}
      />

      {/* Listings Grid */}
      {listings.length === 0 ? (
        <EmptyState
          title="No channels found"
          description="Try changing your search terms or selecting a different platform."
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
