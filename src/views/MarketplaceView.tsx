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

// Plays the payment-review entrance once during this page lifetime, even across tab changes.
let hasPlayedPaymentReviewEntrance = false;

export interface MarketplaceViewProps {
  onOrderCreated: (order: Order) => void;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({ onOrderCreated }) => {
  const { user } = useAuth();
  const [playShieldEntrance, setPlayShieldEntrance] = useState(false);
  const [listings, setListings] = useState<Listing[]>([]);

  useEffect(() => {
    if (hasPlayedPaymentReviewEntrance) return;
    hasPlayedPaymentReviewEntrance = true;
    setPlayShieldEntrance(true);
  }, []);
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
      <div className="relative p-6 sm:p-8 rounded-3xl overflow-hidden border border-amber-200 shadow-xl shadow-amber-950/5 group bg-white eom-hero-surface">
        <div className="absolute inset-0 bg-white eom-hero-backdrop" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(245,158,11,0.10),_transparent_58%)]" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-amber-100/70 blur-[100px] rounded-full" />

        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-5">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 border border-amber-200 shadow-inner group-hover:scale-105 transition-transform duration-500">
              <ShieldCheck className={"w-8 h-8 " + (playShieldEntrance ? "eom-shield-entrance" : "")} />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tighter uppercase">
                  ኢትዮ ONLINE MARKET
                </h3>
                <span className="px-2.5 py-1 rounded-lg text-[10px] bg-gradient-to-r from-amber-400 to-yellow-300 text-amber-950 font-black tracking-widest uppercase shadow-sm shadow-amber-500/15">
                  Payment Review
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl font-medium">
                Payments are reviewed before transfer. Orders complete after buyer confirmation.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 w-full sm:w-auto">
            <div className="flex flex-col items-end hidden sm:flex">
              <span className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Market Fee</span>
              <span className="text-lg font-black text-amber-700 font-mono">25% Locked</span>
            </div>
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
