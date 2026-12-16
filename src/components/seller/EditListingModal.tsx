import React, { useEffect, useState } from 'react';
import { ImagePlus, Save, UploadCloud } from 'lucide-react';
import { Listing } from '../../types';
import { CATEGORIES, PLATFORM_FEE_PERCENTAGE } from '../../constants';
import { apiClient } from '../../api/client';
import { Modal } from '../common/Modal';
import { Input } from '../common/Input';
import { Button } from '../common/Button';
import { Alert } from '../common/Alert';
import { useToast } from '../common/Toast';

interface EditListingModalProps {
  listing: Listing;
  isOpen: boolean;
  onClose: () => void;
  onListingUpdated: (listing: Listing) => void;
}

export const EditListingModal: React.FC<EditListingModalProps> = ({
  listing, isOpen, onClose, onListingUpdated
}) => {
  const { showToast } = useToast();
  const [title, setTitle] = useState(listing.title);
  const [channelUrl, setChannelUrl] = useState(listing.channelUrl);
  const [category, setCategory] = useState(listing.category);
  const [followers, setFollowers] = useState(String(listing.followersCount || 0));
  const [averageViews, setAverageViews] = useState(String(listing.averageViews || ''));
  const [description, setDescription] = useState(listing.description || '');
  const [priceETB, setPriceETB] = useState(String(listing.priceETB || ''));
  const [isMonetized, setIsMonetized] = useState(Boolean(listing.isMonetized));
  const [proofUrl, setProofUrl] = useState(listing.analyticsScreenshotUrl || '');
  const [proofName, setProofName] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setTitle(listing.title);
    setChannelUrl(listing.channelUrl);
    setCategory(listing.category);
    setFollowers(String(listing.followersCount || 0));
    setAverageViews(String(listing.averageViews || ''));
    setDescription(listing.description || '');
    setPriceETB(String(listing.priceETB || ''));
    setIsMonetized(Boolean(listing.isMonetized));
    setProofUrl(listing.analyticsScreenshotUrl || '');
    setProofName('');
    setError('');
  }, [listing.id, isOpen]);

  const price = Number(priceETB) || 0;
  const fee = Math.round(price * PLATFORM_FEE_PERCENTAGE / 100);

  const uploadProof = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setError('Screenshot must be 1MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProofUrl(String(reader.result || ''));
      setProofName(file.name);
      setError('');
    };
    reader.onerror = () => setError('Could not read the screenshot. Please try again.');
    reader.readAsDataURL(file);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const audience = Number(followers);
    let parsedChannelUrl: URL;
    try {
      parsedChannelUrl = new URL(channelUrl.trim());
    } catch {
      setError('Enter a valid public channel URL starting with https://.');
      return;
    }
    if (!title.trim() || !['http:', 'https:'].includes(parsedChannelUrl.protocol)) {
      setError('Enter a channel name and a valid public URL starting with https://.');
      return;
    }
    if (!Number.isFinite(audience) || audience < 1 || !Number.isFinite(price) || price < 100) {
      setError('Enter a valid audience count and a price of at least 100 ETB.');
      return;
    }
    if (!proofUrl) {
      setError('A clear analytics screenshot is required for review.');
      return;
    }

    setIsSaving(true);
    setError('');
    try {
      const handlePart = parsedChannelUrl.pathname.split('/').filter(Boolean)[0] || parsedChannelUrl.hostname;
      const handle = handlePart.startsWith('@') ? handlePart : '@' + handlePart;
      const updated = await apiClient.put<Listing>('/listings/' + listing.id, {
        title: title.trim(),
        channelUrl: channelUrl.trim(),
        handle,
        category,
        followersCount: audience,
        subscribersCount: audience,
        averageViews: averageViews ? Number(averageViews) : undefined,
        description: description.trim(),
        priceETB: price,
        isMonetized,
        analyticsScreenshotUrl: proofUrl
      });

      if (listing.moderationStatus === 'CHANGES_REQUESTED' || listing.moderationStatus === 'REJECTED') {
        await apiClient.post('/listings/' + listing.id + '/resubmit', {});
      }
      showToast('Listing details saved successfully.', 'success');
      onListingUpdated(updated);
      onClose();
    } catch (err: any) {
      setError(err.message || 'The listing could not be updated.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit Channel Listing" maxWidth="max-w-xl">
      <form onSubmit={save} className="space-y-4 text-left">
        {error && <Alert variant="error" title="Please check the details" message={error} />}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Channel name *" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <Input label="Public channel URL *" value={channelUrl} onChange={(e) => setChannelUrl(e.target.value)} required />
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">Category *</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as any)}
              className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-3 text-xs text-slate-100">
              {CATEGORIES.filter((item) => item !== 'All').map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
          <Input label="Followers / Subscribers *" type="number" min="1" value={followers} onChange={(e) => setFollowers(e.target.value)} required />
          <Input label="Average views" type="number" min="0" value={averageViews} onChange={(e) => setAverageViews(e.target.value)} />
          <Input label="Listing price (ETB) *" type="number" min="100" value={priceETB} onChange={(e) => setPriceETB(e.target.value)} required />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">Channel description</label>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-3 text-xs text-slate-100" />
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0B111D] p-3 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200"><ImagePlus className="h-4 w-4 text-rose-300" /> Analytics screenshot</div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-rose-500/40 bg-rose-500/5 p-3 text-xs font-bold text-rose-200">
            <UploadCloud className="h-4 w-4" />{proofName || 'Replace screenshot (optional)'}
            <input type="file" accept="image/*" className="hidden" onChange={uploadProof} />
          </label>
          {proofUrl && <img src={proofUrl} alt="Analytics proof preview" className="max-h-36 w-full rounded-xl border border-slate-800 object-contain" />}
          <p className="text-[10px] text-slate-500">PNG/JPG, maximum 1MB. Use proof you are authorized to share.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setIsMonetized(true)}
            className={'flex-1 rounded-xl border p-3 text-xs font-bold ' + (isMonetized ? 'border-rose-400 bg-rose-500/15 text-rose-200' : 'border-slate-800 text-slate-400')}>Monetized</button>
          <button type="button" onClick={() => setIsMonetized(false)}
            className={'flex-1 rounded-xl border p-3 text-xs font-bold ' + (!isMonetized ? 'border-rose-400 bg-rose-500/15 text-rose-200' : 'border-slate-800 text-slate-400')}>Not Monetized</button>
        </div>
        {price > 0 && <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 text-xs">
          <div className="flex justify-between text-slate-400"><span>Platform fee ({PLATFORM_FEE_PERCENTAGE}%)</span><strong>{fee.toLocaleString()} ETB</strong></div>
          <div className="mt-1 flex justify-between font-bold text-emerald-300"><span>Estimated seller amount</span><strong>{(price - fee).toLocaleString()} ETB</strong></div>
        </div>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="md" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="md" isLoading={isSaving} leftIcon={<Save className="h-4 w-4" />}>Save Changes</Button>
        </div>
      </form>
    </Modal>
  );
};
