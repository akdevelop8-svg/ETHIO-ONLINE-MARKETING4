import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ImagePlus, ShieldCheck, UploadCloud } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Alert } from '../common/Alert';
import { PlatformIcon } from '../common/Badge';
import { PlatformType, Listing } from '../../types';
import { PLATFORMS_DATA, CATEGORIES, PLATFORM_FEE_PERCENTAGE } from '../../constants';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../common/Toast';

export interface CreateListingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onListingCreated: (listing: Listing) => void;
}

const STEPS = ['Channel Info', 'Contact', 'Pricing'];

function compressChannelProfileImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const crop = Math.min(image.naturalWidth, image.naturalHeight);
        const sourceX = Math.floor((image.naturalWidth - crop) / 2);
        const sourceY = Math.floor((image.naturalHeight - crop) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not prepare the channel profile image.');
        context.drawImage(image, sourceX, sourceY, crop, crop, 0, 0, 256, 256);
        let quality = 0.84;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 140_000 && quality > 0.48) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        URL.revokeObjectURL(objectUrl);
        if (dataUrl.length > 160_000) {
          reject(new Error('Channel profile picture is too large after compression. Please choose another image.'));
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
      reject(new Error('The channel profile picture could not be opened.'));
    };
    image.src = objectUrl;
  });
}

export const CreateListingModal: React.FC<CreateListingModalProps> = ({ isOpen, onClose, onListingCreated }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [step, setStep] = useState(0);
  const [platform, setPlatform] = useState<PlatformType>('telegram');
  const [title, setTitle] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [category, setCategory] = useState(CATEGORIES[1]);
  const [followers, setFollowers] = useState('');
  const [averageViews, setAverageViews] = useState('');
  const [description, setDescription] = useState('');
  const [isMonetized, setIsMonetized] = useState(false);
  const [proofUrl, setProofUrl] = useState('');
  const [proofName, setProofName] = useState('');
  const [channelProfileUrl, setChannelProfileUrl] = useState('');
  const [channelProfileName, setChannelProfileName] = useState('');
  const [sellerPhone, setSellerPhone] = useState(user?.phone || '');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [priceETB, setPriceETB] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const price = Number(priceETB) || 0;
  const platformFee = Math.round(price * PLATFORM_FEE_PERCENTAGE / 100);
  const sellerPayout = price - platformFee;

  const uploadProof = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please select an image file for channel analytics proof.');
    if (file.size > 2 * 1024 * 1024) return setError('Screenshot must be 2MB or smaller.');
    const reader = new FileReader();
    reader.onload = () => {
      setProofUrl(String(reader.result || ''));
      setProofName(file.name);
      setError(null);
    };
    reader.onerror = () => setError('The screenshot could not be read. Please choose it again.');
    reader.readAsDataURL(file);
  };


  const uploadChannelProfile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file for the channel profile picture.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Channel profile picture must be 5MB or smaller.');
      return;
    }
    try {
      const compressed = await compressChannelProfileImage(file);
      setChannelProfileUrl(compressed);
      setChannelProfileName(file.name);
      setError(null);
    } catch (uploadError: any) {
      setError(uploadError.message || 'Channel profile picture could not be prepared.');
    }
  };

  const nextStep = () => {
    setError(null);
    if (step === 0) {
      if (!title.trim() || !channelUrl.trim() || !followers.trim()) return setError('Complete the channel name, public link, and audience count first.');
      if (!channelProfileUrl) return setError('Upload the channel profile picture so it can appear on the Marketplace card.');
      if (!proofUrl) return setError('Upload a clear channel analytics screenshot before continuing.');
      if (!/^https?:\/\//i.test(channelUrl.trim())) return setError('Enter the full public channel URL starting with https://');
    }
    if (step === 1 && !sellerPhone.trim()) return setError('A primary contact phone number is required.');
    setStep((current) => Math.min(current + 1, 2));
  };

  const submitListing = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return setError('Sign in before submitting a channel.');
    if (price < 100) return setError('The minimum listing price is 100 ETB.');
    if (!acceptedTerms) return setError('Please confirm that the information is accurate and that you are authorized to submit it.');

    setIsSubmitting(true);
    setError(null);
    try {
      const cleanHandle = channelUrl.trim()
        .replace(/^https?:\/\/(www\.)?/i, '')
        .replace(/^(t\.me\/|instagram\.com\/|tiktok\.com\/|youtube\.com\/|facebook\.com\/)/i, '');
      const handlePart = cleanHandle.split('/')[0];
      const formattedHandle = handlePart.startsWith('@') ? handlePart : '@' + handlePart;
      const newListing = await apiClient.post<Listing>('/listings/create', {
        platform,
        title: title.trim(),
        handle: formattedHandle,
        channelUrl: channelUrl.trim(),
        category,
        priceETB: price,
        followersCount: Number(followers),
        subscribersCount: Number(followers),
        averageViews: averageViews ? Number(averageViews) : undefined,
        isMonetized: platform === 'youtube' && isMonetized,
        description: description.trim(),
        analyticsScreenshotUrl: proofUrl,
        profileImageUrl: channelProfileUrl,
        sellerTelegram: user.username || undefined,
        sellerPhone: sellerPhone.trim(),
        sellerSecondaryPhone: secondaryPhone.trim() || undefined
      });
      showToast('Your channel was submitted for admin review.', 'success');
      onListingCreated(newListing);
      setStep(0);
    } catch (err: any) {
      setError(err.message || 'The channel could not be submitted.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="List a Channel" maxWidth="max-w-xl">
      <div className="space-y-5 text-left">
        <div className="flex items-center justify-between gap-2">
          {STEPS.map((label, index) => (
            <div key={label} className="flex-1">
              <div className={'h-1.5 rounded-full ' + (index <= step ? 'bg-rose-400' : 'bg-slate-800')} />
              <span className={'mt-2 block text-[10px] font-bold ' + (index === step ? 'text-rose-300' : 'text-slate-500')}>
                {index + 1}. {label}
              </span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3">
          <div className="flex items-center gap-2 text-rose-300 text-xs font-bold"><ShieldCheck className="w-4 h-4" />Secure EOM listing review</div>
          <p className="mt-1 text-[11px] text-slate-400">Submit accurate public channel information. EOM reviews each listing before it appears in the marketplace.</p>
        </div>
        {error && <Alert variant="error" title="Please check the form" message={error} />}

        {step === 0 && (
          <div className="space-y-4">
            <div>
              <label className="mb-2 block text-xs font-semibold text-slate-300">Choose Platform</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PLATFORMS_DATA.map((item) => (
                  <button key={item.id} type="button" onClick={() => { setPlatform(item.id); if (item.id !== 'youtube') setIsMonetized(false); }}
                    className={'flex items-center gap-2 rounded-xl border p-3 text-xs font-bold transition-colors ' + (platform === item.id ? 'border-rose-400 bg-rose-500/15 text-rose-200' : 'border-slate-800 bg-[#080D16] text-slate-400 hover:border-slate-600')}>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800"><PlatformIcon platform={item.id} className="h-4 w-4" /></span>
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#0B111D] p-4 space-y-3">
              <div><h4 className="text-sm font-bold text-slate-100">Channel Information</h4><p className="mt-1 text-[11px] text-slate-400">Provide a public link and accurate channel details.</p></div>
              <Input label="Channel name *" placeholder="Enter channel or page name" value={title} onChange={(e) => setTitle(e.target.value)} required />
              <Input label="Channel link *" placeholder="https://t.me/yourchannel" value={channelUrl} onChange={(e) => setChannelUrl(e.target.value)} required />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Category *</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as any)} className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-3 text-xs text-slate-100">
                    {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </div>
                <Input label="Followers / Subscribers *" type="number" min="1" placeholder="e.g. 25000" value={followers} onChange={(e) => setFollowers(e.target.value)} required />
              </div>
              <Input label="Average views (optional)" type="number" min="0" placeholder="e.g. 8000" value={averageViews} onChange={(e) => setAverageViews(e.target.value)} />
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Channel description</label>
                <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the channel topic, audience, and recent activity..." className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-3 text-xs text-slate-100 placeholder:text-slate-600" />
              </div>
              {platform === 'youtube' && (
                <div>
                  <span className="mb-2 block text-xs font-semibold text-slate-300">YouTube monetization status</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setIsMonetized(true)} className={'rounded-xl border p-3 text-xs font-bold ' + (isMonetized ? 'border-rose-400 bg-rose-500/15 text-rose-200' : 'border-slate-800 text-slate-400')}>Monetized</button>
                    <button type="button" onClick={() => setIsMonetized(false)} className={'rounded-xl border p-3 text-xs font-bold ' + (!isMonetized ? 'border-rose-400 bg-rose-500/15 text-rose-200' : 'border-slate-800 text-slate-400')}>Not Monetized</button>
                  </div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-indigo-500/25 bg-[#0B111D] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <ImagePlus className="h-5 w-5 text-indigo-300" />
                  <div>
                    <h4 className="text-xs font-bold text-slate-100">Channel Profile Photo *</h4>
                    <p className="text-[10px] text-slate-500">This image appears in the small circle beside the channel name on Marketplace.</p>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-400/40 bg-indigo-500/5 p-4 text-xs font-bold text-indigo-200">
                  <UploadCloud className="h-5 w-5" />{channelProfileName || 'Upload channel profile photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={uploadChannelProfile} />
                </label>
                {channelProfileUrl && (
                  <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
                    <img src={channelProfileUrl} alt="Channel profile preview" className="h-14 w-14 rounded-full border border-indigo-400/30 object-cover" />
                    <span className="min-w-0 truncate text-[10px] text-slate-400">Marketplace channel icon preview</span>
                  </div>
                )}
                <p className="text-[10px] text-slate-500">Square profile photo works best. Maximum original file size: 5MB.</p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#0B111D] p-4 space-y-3">
                <div className="flex items-center gap-2"><ImagePlus className="h-5 w-5 text-rose-300" /><div><h4 className="text-xs font-bold text-slate-100">Account Dashboard / Analytics *</h4><p className="text-[10px] text-slate-500">Upload a recent screenshot from the channel's own analytics page.</p></div></div>
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-2 text-emerald-200"><CheckCircle2 className="mb-1 h-4 w-4" />Clear, uncropped proof with channel identity and audience metrics.</div>
                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-2 text-rose-200"><span className="mb-1 block text-sm font-black">×</span>Blurred, edited, unrelated, or incomplete screenshots.</div>
                </div>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-rose-500/40 bg-rose-500/5 p-4 text-xs font-bold text-rose-200">
                  <UploadCloud className="h-5 w-5" />{proofName || 'Upload analytics screenshot'}
                  <input type="file" accept="image/*" className="hidden" onChange={uploadProof} />
                </label>
                {proofUrl && <img src={proofUrl} alt="Analytics proof preview" className="max-h-40 w-full rounded-xl border border-slate-800 object-contain" />}
                <p className="text-[10px] text-slate-500">Upload only proof you are authorized to share. Maximum file size: 2MB.</p>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="rounded-2xl border border-slate-800 bg-[#0B111D] p-4 space-y-4">
            <h4 className="text-sm font-bold text-slate-100">Contact Information</h4>
            <p className="text-[11px] text-slate-400">Add contact numbers so EOM can reach you about verification and listing status.</p>
            <Input label="Primary phone number *" placeholder="+251..." value={sellerPhone} onChange={(e) => setSellerPhone(e.target.value)} required />
            <Input label="Secondary phone number (optional)" placeholder="+251..." value={secondaryPhone} onChange={(e) => setSecondaryPhone(e.target.value)} />
            <div className="rounded-xl bg-slate-900/70 p-3 text-[10px] text-slate-400">Your contact details are used for listing verification and order coordination. They are not shown publicly in the marketplace.</div>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={submitListing} className="space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-[#0B111D] p-4 space-y-3">
              <h4 className="text-sm font-bold text-slate-100">Set Your Price</h4>
              <Input label="Listing price (ETB) *" type="number" min="100" placeholder="e.g. 35000" value={priceETB} onChange={(e) => setPriceETB(e.target.value)} required />
              {price > 0 && <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 text-xs space-y-2">
                <div className="flex justify-between text-slate-400"><span>Listing price</span><strong className="text-slate-100">{price.toLocaleString()} ETB</strong></div>
                <div className="flex justify-between text-slate-400"><span>EOM fee ({PLATFORM_FEE_PERCENTAGE}%)</span><strong>{platformFee.toLocaleString()} ETB</strong></div>
                <div className="flex justify-between border-t border-slate-800 pt-2 font-bold text-rose-300"><span>Estimated seller amount ({100 - PLATFORM_FEE_PERCENTAGE}%)</span><strong>{sellerPayout.toLocaleString()} ETB</strong></div>
              </div>}
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-[10px] text-rose-100">The server calculates the EOM fee and seller amount. The browser cannot change the commission.</div>
              {price > 0 && (
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Price strength</span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-[10px] font-black text-emerald-300">
                      {price < 25000 ? 'VERY GOOD PRICE' : price <= 100000 ? 'GOOD PRICE' : 'MEDIUM PRICE'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    {price < 25000
                      ? 'This listing is within the lower price range used by EOM price guidance.'
                      : price <= 100000
                        ? 'This listing is within EOM’s standard price range.'
                        : 'This listing is in the higher price range. Check that the asking price matches the channel’s value.'}
                  </p>
                </div>
              )}
              <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-amber-200">Seller Permission</h4>
                  <span className="text-[9px] font-bold text-amber-300">Required</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  I confirm that I own this channel or have the authority to sell it, and that the submitted channel details and analytics screenshot are accurate.
                </p>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  I understand that EOM must review and approve the listing before it becomes visible in the marketplace. I will provide the correct ownership handover after a verified order.
                </p>
                <label className="flex items-start gap-2 rounded-xl border border-slate-700/70 bg-[#070B14] p-3 text-[11px] text-slate-200">
                  <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="mt-0.5 accent-rose-400" />
                  <span>I agree to the seller permissions above and confirm that the information is complete and truthful.</span>
                </label>
              </div>

            </div>
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="secondary" size="md" onClick={() => setStep(1)} leftIcon={<ArrowLeft className="h-4 w-4" />}>Back</Button>
              <Button type="submit" variant="primary" size="md" isLoading={isSubmitting} leftIcon={<UploadCloud className="h-4 w-4" />}>List Channel</Button>
            </div>
          </form>
        )}

        {step < 2 && <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="secondary" size="md" onClick={() => step === 0 ? onClose() : setStep(0)} leftIcon={<ArrowLeft className="h-4 w-4" />}>{step === 0 ? 'Cancel' : 'Back'}</Button>
          <Button type="button" variant="primary" size="md" onClick={nextStep} rightIcon={<ArrowRight className="h-4 w-4" />}>Next</Button>
        </div>}
      </div>
    </Modal>
  );
};