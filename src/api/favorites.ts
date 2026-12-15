import { Router, Response } from 'express';
import { requireAuth, AuthRequest } from '../middleware/authMiddleware.js';
import { defaultStorageAdapter } from '../services/persistence/index.js';
import { listingService } from '../services/marketplace/listingService.js';
import { User } from '../types/index.js';

interface FavoriteRecord {
  id: string;
  listingIds: string[];
  updatedAt: string;
}

export const favoritesRouter = Router();

favoritesRouter.get('/', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const record = defaultStorageAdapter.getAll<FavoriteRecord>('buyer_favorites').find((item) => item.id === user.id);
    res.json(record?.listingIds || []);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Could not load saved channels.' });
  }
});

favoritesRouter.post('/:listingId/toggle', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const listingId = String(req.params.listingId || '').trim();
    const listing = listingService.getRawListingById(listingId);
    if (!listing || listing.moderationStatus !== 'APPROVED' || listing.status !== 'ACTIVE' || listing.isDemo || listing.isSeedData) {
      return res.status(404).json({ error: 'This channel is not available to save.' });
    }

    const all = defaultStorageAdapter.getAll<FavoriteRecord>('buyer_favorites');
    const current = all.find((item) => item.id === user.id) || { id: user.id, listingIds: [], updatedAt: new Date().toISOString() };
    const exists = current.listingIds.includes(listingId);
    const listingIds = exists ? current.listingIds.filter((id) => id !== listingId) : [...current.listingIds, listingId];
    const updated = { ...current, listingIds, updatedAt: new Date().toISOString() };
    defaultStorageAdapter.save('buyer_favorites', updated);
    res.json({ favorites: listingIds, isSaved: !exists });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Could not update saved channels.' });
  }
});