import React from 'react';
import { Search, Layers, SlidersHorizontal, ArrowUpDown } from 'lucide-react';
import { PlatformType, MarketplaceFilters } from '../../types';
import { PlatformIcon } from '../common/Badge';

export interface MarketplaceFilterBarProps {
  filters: MarketplaceFilters;
  onFilterChange: (updated: Partial<MarketplaceFilters>) => void;
  categories: string[];
}

const PLATFORM_NAV_ITEMS: { id: PlatformType; name: string }[] = [
  { id: 'facebook', name: 'Facebook' },
  { id: 'telegram', name: 'Telegram' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'youtube', name: 'YouTube' }
];

export const MarketplaceFilterBar: React.FC<MarketplaceFilterBarProps> = ({ filters, onFilterChange, categories }) => {
  const chip = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[10px] font-bold transition-colors ${active
      ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-md shadow-amber-500/15'
      : 'border-[#2b3b52] bg-[#142236] text-slate-300 hover:border-slate-500 hover:text-white'}`;

  return (
    <section className="w-full space-y-3 rounded-2xl border border-[#293a51] bg-[#101c2d] p-3">
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-amber-300" />
        <h3 className="text-[11px] font-black uppercase tracking-[0.12em] text-slate-200">Social Platforms</h3>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
        <button type="button" onClick={() => onFilterChange({ platform: 'all' })} className={chip(filters.platform === 'all' || !filters.platform)}>
          <Layers className="h-3.5 w-3.5" /> All
        </button>
        {PLATFORM_NAV_ITEMS.map((platform) => {
          const active = filters.platform === platform.id;
          return (
            <button key={platform.id} type="button" onClick={() => onFilterChange({ platform: platform.id })} className={chip(active)}>
              <PlatformIcon platform={platform.id} className="h-3.5 w-3.5" />
              {platform.name}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <label className="relative sm:col-span-6">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            aria-label="Search channels"
            placeholder="Search channels, @username, category..."
            className="w-full rounded-xl border border-[#2a3a50] bg-[#0b1625] py-2.5 pl-9 pr-3 text-[11px] text-slate-100 outline-none transition focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/10"
            value={filters.searchKeyword || ''}
            onChange={(event) => onFilterChange({ searchKeyword: event.target.value })}
          />
        </label>

        <label className="relative sm:col-span-3">
          <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <select
            aria-label="Filter by category"
            value={filters.category || 'all'}
            onChange={(event) => onFilterChange({ category: event.target.value })}
            className="w-full appearance-none rounded-xl border border-[#2a3a50] bg-[#0b1625] py-2.5 pl-8 pr-2 text-[11px] text-slate-200 outline-none focus:border-amber-400/60"
          >
            <option value="all">All Categories</option>
            {categories.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>

        <label className="relative sm:col-span-3">
          <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <select
            aria-label="Sort listings"
            value={filters.sortBy || 'popular'}
            onChange={(event) => onFilterChange({ sortBy: event.target.value as any })}
            className="w-full appearance-none rounded-xl border border-[#2a3a50] bg-[#0b1625] py-2.5 pl-8 pr-2 text-[11px] text-slate-200 outline-none focus:border-amber-400/60"
          >
            <option value="popular">Most Popular</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="followers_desc">Most Followers</option>
            <option value="newest">Newest Listings</option>
          </select>
        </label>
      </div>
    </section>
  );
};
