import React from 'react';
import { Users, Eye, ChevronRight, Heart, BadgeCheck } from 'lucide-react';
import { Listing } from '../../types';
import { PlatformBadge, VerificationBadge, ListingStatusBadge, NewBadge, PlatformIcon } from '../common/Badge';

export interface ListingCardProps {
  listing: Listing;
  onSelect: (listing: Listing) => void;
  onToggleFavorite?: (listingId: string) => void;
  isFavorite?: boolean;
  index?: number;
}

const platformAccent: Record<string, string> = {
  facebook: '#2584ed',
  telegram: '#27a6dc',
  tiktok: '#26d5d0',
  youtube: '#ef4444'
};

export const ListingCard: React.FC<ListingCardProps> = ({
  listing,
  onSelect,
  onToggleFavorite,
  isFavorite = false
}) => {
  const isSold = listing.status === 'SOLD' || listing.status === 'SOLD_OUT';
  const isInProgress = listing.status === 'ON_PROGRESS';
  const audienceCount = listing.followersCount || listing.subscribersCount || 0;
  const reachCount = listing.averageViews || listing.totalViews || listing.totalLikes || 0;
  const metricLabel = listing.platform === 'youtube' || listing.platform === 'telegram' ? 'Subscribers' : 'Followers';
  const accent = platformAccent[listing.platform] || '#d5a93f';

  const toggleFavorite = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onToggleFavorite?.(listing.id);
  };

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onSelect(listing)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(listing);
        }
      }}
      className="group relative overflow-hidden rounded-2xl border border-[#293b53] bg-gradient-to-br from-[#17263b] via-[#111e30] to-[#101a29] p-3 text-left shadow-lg shadow-black/10 transition-all hover:border-amber-400/45 hover:shadow-amber-500/5 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
      style={{ borderLeftWidth: 3, borderLeftColor: accent }}
    >
      <div className="flex items-start gap-3">
        <div className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-[#0b1422]" style={{ boxShadow: `0 0 20px ${accent}22` }}>
          {listing.profileImageUrl ? (
            <img src={listing.profileImageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <PlatformIcon platform={listing.platform} className="h-8 w-8" />
          )}
          {listing.verificationBadge && (
            <span className="absolute bottom-0.5 right-0.5 grid h-4 w-4 place-items-center rounded-full border border-[#101a29] bg-emerald-500 text-white">
              <BadgeCheck className="h-3 w-3" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="line-clamp-1 text-[13px] font-extrabold leading-snug text-slate-50 transition-colors group-hover:text-amber-200">{listing.title}</h4>
              <p className="mt-0.5 truncate text-[10px] font-semibold text-slate-400">{listing.handle} <span className="px-1 text-slate-600">•</span> {listing.category}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={toggleFavorite}
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  className={`grid h-7 w-7 place-items-center rounded-lg transition-colors ${isFavorite ? 'bg-rose-500/15 text-rose-400' : 'text-slate-500 hover:bg-white/5 hover:text-rose-300'}`}
                >
                  <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
                </button>
              )}
              <ListingStatusBadge status={listing.status} />
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <PlatformBadge platform={listing.platform} />
            {listing.verificationBadge && <VerificationBadge badge={listing.verificationBadge} />}
            {listing.isNew && <NewBadge />}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#2b3c52] bg-[#0c1726]/70 px-3 py-2.5">
        <div className="min-w-0">
          <span className="block text-[8px] font-bold uppercase tracking-[0.13em] text-slate-500">{metricLabel}</span>
          <span className="mt-1 flex items-center gap-1.5 text-[12px] font-black tabular-nums text-slate-100">
            <Users className="h-3.5 w-3.5 text-sky-400" /> {audienceCount > 0 ? audienceCount.toLocaleString() : 'Not provided'}
          </span>
        </div>
        <div className="min-w-0">
          <span className="block text-[8px] font-bold uppercase tracking-[0.13em] text-slate-500">Average Reach</span>
          <span className="mt-1 flex items-center gap-1.5 text-[12px] font-black tabular-nums text-slate-100">
            <Eye className="h-3.5 w-3.5 text-cyan-400" /> {reachCount > 0 ? reachCount.toLocaleString() : 'Not provided'}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/5 pt-2.5">
        <div className="min-w-0">
          <span className="block text-[8px] font-bold uppercase tracking-[0.13em] text-slate-500">Listing Price</span>
          <span className="font-mono text-[17px] font-black tracking-tight text-amber-300">{Number(listing.priceETB).toLocaleString()} <span className="text-[10px]">ETB</span></span>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[10px] font-black uppercase tracking-wide ${isSold ? 'bg-slate-700 text-slate-300' : isInProgress ? 'bg-amber-400/15 text-amber-200' : 'bg-[#0876df] text-white shadow-md shadow-blue-900/20'}`}>
          {isSold ? 'Sold Out' : isInProgress ? 'In Progress' : 'View / Buy'}
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </article>
  );
};
