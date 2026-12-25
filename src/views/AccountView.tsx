import React, { useEffect, useState } from 'react';
import { ArrowLeft, Heart, ImagePlus, LayoutDashboard, LogOut, MessageCircle, Trash2, User, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { useToast } from '../components/common/Toast';
import { apiClient } from '../api/client';
import { AppTab, Listing } from '../types';

export interface AccountViewProps {
  onOpenAdminSupport: () => void;
  onNavigateToTab: (tab: AppTab) => void;
}

type AccountPanel = 'menu' | 'profile' | 'favorites';

function compressProfileImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 128;
        const crop = Math.min(image.naturalWidth, image.naturalHeight);
        const sourceX = Math.floor((image.naturalWidth - crop) / 2);
        const sourceY = Math.floor((image.naturalHeight - crop) / 2);
        canvas.width = size;
        canvas.height = size;

        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not prepare the profile image.');
        context.drawImage(image, sourceX, sourceY, crop, crop, 0, 0, size, size);

        let quality = 0.82;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 110_000 && quality > 0.45) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        URL.revokeObjectURL(objectUrl);
        if (dataUrl.length > 120_000) {
          reject(new Error('This image is too detailed. Please choose another picture.'));
          return;
        }
        resolve(dataUrl);
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('This picture could not be opened. Please choose another image.'));
    };
    image.src = objectUrl;
  });
}

export const AccountView: React.FC<AccountViewProps> = ({ onOpenAdminSupport, onNavigateToTab }) => {
  const { user, logout, updateProfile, openAuthModal } = useAuth();
  const { showToast } = useToast();
  const [panel, setPanel] = useState<AccountPanel>('menu');
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '/logo.jpg');
  const [profileImageUpload, setProfileImageUpload] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [favorites, setFavorites] = useState<Listing[]>([]);
  const [isLoadingFavorites, setIsLoadingFavorites] = useState(false);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setUsername(user?.username || '');
    setPhone(user?.phone || '');
    setAvatarUrl(user?.avatarUrl || '/logo.jpg');
    setProfileImageUpload(undefined);
  }, [user?.id, user?.fullName, user?.username, user?.phone, user?.avatarUrl]);

  const loadFavorites = async () => {
    if (!user) return;
    setIsLoadingFavorites(true);
    try {
      const [ids, listings] = await Promise.all([
        apiClient.get<string[]>('/favorites'),
        apiClient.get<Listing[]>('/listings')
      ]);
      setFavorites(listings.filter((listing) => ids.includes(listing.id)));
    } catch (err: any) {
      showToast(err.message || 'Could not load saved channels.', 'error');
      setFavorites([]);
    } finally {
      setIsLoadingFavorites(false);
    }
  };

  useEffect(() => {
    if (panel === 'favorites') loadFavorites();
  }, [panel, user?.id]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await updateProfile({ fullName: fullName.trim(), phone: phone.trim(), username: username.trim(), ...(profileImageUpload ? { avatarUrl: profileImageUpload } : {}) });
      setProfileImageUpload(undefined);
      showToast('Profile updated successfully.', 'success');
      setPanel('menu');
    } catch (err: any) {
      showToast(err.message || 'Profile could not be saved.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleProfileImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Please choose an image smaller than 5 MB.', 'error');
      return;
    }
    try {
      const compressedImage = await compressProfileImage(file);
      setAvatarUrl(compressedImage);
      setProfileImageUpload(compressedImage);
      showToast('Profile picture preview updated. Save Profile to publish it.', 'info');
    } catch (error: any) {
      showToast(error.message || 'Profile picture could not be prepared.', 'error');
    }
  };

  const removeFavorite = async (listingId: string) => {
    try {
      await apiClient.post('/favorites/' + listingId + '/toggle', {});
      setFavorites((current) => current.filter((listing) => listing.id !== listingId));
    } catch (err: any) {
      showToast(err.message || 'Could not remove saved channel.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-slate-800 bg-[#101827] p-8 text-center space-y-4">
        <UserRound className="mx-auto h-10 w-10 text-teal-300" />
        <h3 className="text-base font-bold text-slate-100">Sign in to your account</h3>
        <Button variant="primary" size="md" onClick={() => openAuthModal('signin')}>Sign In / Register</Button>
      </div>
    );
  }

  if (panel === 'profile') {
    return (
      <div className="mx-auto max-w-xl space-y-4 pb-24 text-left">
        <button type="button" onClick={() => setPanel('menu')} className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Account
        </button>
        <form onSubmit={handleSaveProfile} className="rounded-3xl border border-slate-800 bg-[#101827] p-5 space-y-4">
          <div className="flex items-center gap-3">
            <img src={avatarUrl || '/logo.jpg'} alt="Your EOM profile preview" className="h-16 w-16 rounded-xl border border-slate-700 object-cover" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-100">User Profile</h3>
              <p className="mt-1 text-xs text-slate-500">Choose the picture shown beside your listings in the Marketplace.</p>
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-[11px] font-bold text-indigo-200 hover:bg-indigo-500/20">
                <ImagePlus className="h-3.5 w-3.5" />
                Change Profile Photo
                <input type="file" accept="image/*" className="sr-only" onChange={handleProfileImageChange} />
              </label>
            </div>
          </div>
          <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input label="Email address" value={user.email} disabled />
          <Input label="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <Input label="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button type="submit" variant="primary" size="md" fullWidth isLoading={isSaving}>Save Profile</Button>
        </form>
      </div>
    );
  }

  if (panel === 'favorites') {
    return (
      <div className="mx-auto max-w-xl space-y-4 pb-24 text-left">
        <button type="button" onClick={() => setPanel('menu')} className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Account
        </button>
        <div className="rounded-3xl border border-slate-800 bg-[#101827] p-5">
          <h3 className="text-base font-bold text-slate-100">Channel Favorite</h3>
          <p className="mt-1 text-xs text-slate-500">Channels saved from the marketplace.</p>
        </div>
        {isLoadingFavorites ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading saved channels…</div>
        ) : favorites.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#101827] p-6 text-center text-xs text-slate-400 space-y-3">
            You have not saved any channels yet.
            <Button variant="secondary" size="sm" fullWidth onClick={() => onNavigateToTab('marketplace')}>Browse Marketplace</Button>
          </div>
        ) : (
          <div className="space-y-2">
            {favorites.map((listing) => (
              <div key={listing.id} className="rounded-2xl border border-slate-800 bg-[#101827] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-teal-300">{listing.platform}</div>
                  <h4 className="truncate text-sm font-bold text-slate-100">{listing.title}</h4>
                  <p className="text-xs text-slate-400">{Number(listing.priceETB).toLocaleString()} ETB · {(listing.followersCount || 0).toLocaleString()} followers</p>
                </div>
                <button type="button" onClick={() => removeFavorite(listing.id)} className="rounded-xl border border-rose-500/30 p-2 text-rose-300 hover:bg-rose-500/10" aria-label="Remove favorite">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const actions = [
    { label: 'User Profile', icon: <User className="h-5 w-5" />, action: () => setPanel('profile') },
    { label: 'Account Dashboard', icon: <LayoutDashboard className="h-5 w-5" />, action: () => onNavigateToTab('dashboard') },
    { label: 'Channel Favorite', icon: <Heart className="h-5 w-5" />, action: () => setPanel('favorites') },
    { label: 'Chat with Admin', icon: <MessageCircle className="h-5 w-5" />, action: onOpenAdminSupport },
    { label: 'Logout', icon: <LogOut className="h-5 w-5" />, action: logout }
  ];

  return (
    <div className="mx-auto max-w-xl space-y-3 pb-24 text-left">
      <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#13243a] to-[#0b111d] p-5">
        <div className="flex items-center gap-3">
          <img src={user.avatarUrl || '/logo.jpg'} alt="Ethio Online Market profile" className="h-14 w-14 rounded-2xl border border-slate-700 object-cover" />
          <div className="min-w-0">
            <div className="eom-profile-kicker text-[10px] font-bold uppercase tracking-[0.2em]">Account</div>
            <h2 className="eom-profile-name mt-1 truncate text-lg font-black">{user.fullName || user.username || 'EOM User'}</h2>
            <p className="eom-profile-meta truncate text-xs">{user.email}</p>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {actions.map((item) => (
          <button key={item.label} type="button" onClick={item.action}
            className="flex w-full items-center justify-between rounded-2xl border border-slate-800 bg-[#101827] px-4 py-4 text-left text-sm font-bold text-slate-100 transition-colors hover:border-teal-500/50 hover:bg-[#142032]">
            <span className="flex items-center gap-3">{item.icon}<span>{item.label}</span></span>
            <span className="text-slate-600">›</span>
          </button>
        ))}
      </div>
    </div>
  );
};