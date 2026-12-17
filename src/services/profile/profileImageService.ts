import { defaultStorageAdapter } from '../persistence/index.js';

const PROFILE_MEDIA_COLLECTION = 'eom_user_profile_media_v1';
const MAX_PROFILE_AVATAR_DATA_URL_LENGTH = 120_000;

interface StoredProfileAvatar {
  id: string;
  avatarUrl: string;
  updatedAt: string;
}

/** Returns the stored image data for the public avatar image endpoint. */
export function getProfileAvatarDataUrl(userId: string): string | null {
  try {
    const saved = defaultStorageAdapter
      .getAll<StoredProfileAvatar>(PROFILE_MEDIA_COLLECTION)
      .find((item) => item.id === userId);
    return saved?.avatarUrl || null;
  } catch {
    return null;
  }
}

/** Returns a cache-safe URL for the profile picture, or the EOM logo. */
export function getProfileAvatarUrl(userId: string, fallback?: string): string {
  const dataUrl = getProfileAvatarDataUrl(userId);
  if (!dataUrl) return fallback || '/logo.jpg';

  try {
    const saved = defaultStorageAdapter
      .getAll<StoredProfileAvatar>(PROFILE_MEDIA_COLLECTION)
      .find((item) => item.id === userId);
    const version = encodeURIComponent(saved?.updatedAt || '1');
    return '/api/profile/avatar/' + encodeURIComponent(userId) + '?v=' + version;
  } catch {
    return fallback || '/logo.jpg';
  }
}

/**
 * Store a small, browser-resized image in the generic PostgreSQL persistence
 * store. Large uploads and non-image data URLs are rejected before persistence.
 */
export function saveProfileAvatarUrl(userId: string, avatarUrl: string): string {
  if (!userId) throw new Error('A signed-in account is required to update the profile image.');
  if (typeof avatarUrl !== 'string' || avatarUrl.length > MAX_PROFILE_AVATAR_DATA_URL_LENGTH) {
    throw new Error('Profile image is too large. Please choose a smaller picture.');
  }
  if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatarUrl)) {
    throw new Error('Please upload a valid JPG, PNG, or WebP profile picture.');
  }

  defaultStorageAdapter.save<StoredProfileAvatar>(PROFILE_MEDIA_COLLECTION, {
    id: userId,
    avatarUrl,
    updatedAt: new Date().toISOString()
  });
  return avatarUrl;
}

/** Remove a custom picture and restore the standard EOM logo. */
export function clearProfileAvatar(userId: string): void {
  if (userId) defaultStorageAdapter.delete(PROFILE_MEDIA_COLLECTION, userId);
}

/** Resolves profile images for marketplace cards without exposing account data. */
export function getProfileAvatarUrls(userIds: string[]): Map<string, string> {
  const requested = new Set(userIds.filter(Boolean));
  const avatars = new Map<string, string>();
  try {
    for (const item of defaultStorageAdapter.getAll<StoredProfileAvatar>(PROFILE_MEDIA_COLLECTION)) {
      if (requested.has(item.id) && item.avatarUrl) {
        const version = encodeURIComponent(item.updatedAt || '1');
        avatars.set(item.id, '/api/profile/avatar/' + encodeURIComponent(item.id) + '?v=' + version);
      }
    }
  } catch {
    // Public listings still render with the safe EOM logo fallback.
  }
  return avatars;
}
