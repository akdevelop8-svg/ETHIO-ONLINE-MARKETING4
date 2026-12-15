import { apiClient } from "../../api/client";
import React, { useState } from 'react';
import { Send, Upload, DollarSign, ShieldCheck, Users, Eye, Info, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Alert } from '../common/Alert';
import { PlatformType, Listing } from '../../types';
import { PLATFORMS_DATA, CATEGORIES_DATA } from '../../constants';
import { PlatformIcon } from '../common/Badge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../common/Toast';

export interface CreateListingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onListingCreated: (listing: Listing) => void;
}

const STEPS = ['Channel details', 'Audience & proof', 'Price & approval'];

export const CreateListingModal: React.FC<CreateListingModalProps> = ({
  isOpen,
  onClose,
  onListingCreated
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [step, setStep] = useState(1);
  const [platform, setPlatform] = useState<PlatformType>('telegram');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES_DATA[0]);
  const [channelUrl, setChannelUrl] = useState('');
  const [priceETB, setPriceETB] = useState('');
  const [subscriberCount, setSubscriberCount] = useState('');
  const [avgViews, setAvgViews] = useState('');
  const [description, setDescription] = useState('');
  const [accountAge, setAccountAge] = useState('');
  const [isMonetized, setIsMonetized] = useState(false);
  const [ownershipProofUrl, setOwnershipProofUrl] = useState('');
  const [profileImageUrl, setProfileImageUrl] = useState('');
  const [acceptedSellerRules, setAcceptedSellerRules] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calculatedFee = priceETB ? Math.round((Number(priceETB) * 25) / 100) : 0;
  const calculatedPayout = priceETB ? Number(priceETB) - calculatedFee : 0;

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Image size must be less than 2MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setter(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  };

  const handleContinue = () => {
    setError(null);
    if (step === 1 && (!title.trim() || !channelUrl.trim())) {
      setError('Add the channel name and public URL or username before continuing.');
      return;
    }
    if (step === 2 && !user) {
      setError('Sign in again before submitting a channel.');
      return;
    }
    setStep((current) => Math.min(3, current + 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError('You must be signed in to list a channel.');
      return;
    }
    if (!title.trim() || !channelUrl.trim() || !priceETB) {
      setError('Please complete the channel name, public URL, and listing price.');
      setStep(1);
      return;
    }
    if (Number(priceETB) < 100 || !Number.isFinite(Number(priceETB))) {
      setError('Enter a valid listing price of at least 100 ETB.');
      return;
    }
    if (!acceptedSellerRules) {
      setError('Confirm that you own this channel or have permission to transfer it.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const cleanHandle = channelUrl.trim().replace(
        /^https?:\/\/(www\.)?(facebook\.com\/|t\.me\/|tiktok\.com\/@?|youtube\.com\/@?)/i,
        ''
      );
      const formattedHandle = cleanHandle.startsWith('@') ? cleanHandle : '@' + cleanHandle.replace(/^\/+/, '');

      const newListing = await apiClient.post<Listing>('/listings/create', {
        platform,
        title: title.trim(),
        handle: formattedHandle || '@' + title.toLowerCase().replace(/\s+/g, '_'),
        channelUrl: channelUrl.trim(),
        category,
        priceETB: Number(priceETB),
        followersCount: subscriberCount ? Number(subscriberCount) : 0,
        subscribersCount: subscriberCount ? Number(subscriberCount) : undefined,
        averageViews: avgViews ? Number(avgViews) : undefined,
        accountAgeMonths: accountAge ? Number(accountAge) : undefined,
        isMonetized,
        description: description.trim(),
        analyticsScreenshotUrl: ownershipProofUrl.trim() || undefined,
        profileImageUrl: profileImageUrl.trim() || undefined,
        sellerTelegram: user.username || undefined,
        sellerPhone: user.phone || undefined
      });

      showToast('Channel listing submitted for review.', 'success');
      onListingCreated(newListing);
      setStep(1);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to submit channel listing.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="List a channel for sale" maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-4 text-left">
        <div className="space-y-3 rounded-2xl border border-emerald-900/60 bg-[#0b1516] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Step {step} of 3</span>
            <span className="text-[10px] font-semibold text-slate-400">{STEPS[step - 1]}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {STEPS.map((label, index) => (
              <div key={label} className={`h-1.5 rounded-full ${index < step ? 'bg-emerald-400' : 'bg-slate-700'}`} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {STEPS.map((label, index) => (
              <span key={label} className={`text-[9px] leading-tight ${index + 1 === step ? 'font-bold text-slate-100' : 'text-slate-500'}`}>{label}</span>
            ))}
          </div>
        </div>

        {error && <Alert variant="error" title="Please check the form" message={error} />}

        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs leading-relaxed text-slate-300">
              <span className="mb-1 block font-bold text-emerald-300">Select the social media platform</span>
              Choose one of the four platforms currently supported by BIRQ GEBEYA.
            </div>
            <div>
              <label className="mb-2.5 block text-xs font-semibold text-slate-300">Platform *</label>
              <div className="grid grid-cols-2 gap-2">
                {PLATFORMS_DATA.map((p) => {
                  const selected = platform === p.id;
                  return (
                    <button key={p.id} type="button" onClick={() => setPlatform(p.id as PlatformType)}
                      className={`flex items-center gap-3 rounded-xl border p-3 text-left text-xs font-bold transition-all ${selected ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200' : 'border-slate-800 bg-[#0b1217] text-slate-400 hover:border-slate-600'}`}>
                      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${selected ? 'bg-emerald-500/20' : 'bg-slate-800'}`}>
                        <PlatformIcon platform={p.id as PlatformType} className="h-4 w-4" />
                      </span>
                      {p.name}
                      {selected && <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-300" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <Input label="Channel title / display name *" placeholder="e.g. Ethiopian Tech Updates" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-300">Category *</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="w-full rounded-xl border border-slate-800 bg-[#0b1217] px-3.5 py-2.5 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30">
                  {CATEGORIES_DATA.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
              <Input label="Public channel URL / username *" placeholder="https://t.me/yourchannel or @username" value={channelUrl} onChange={(e) => setChannelUrl(e.target.value)} required />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-xs leading-relaxed text-sky-100/90">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              Add genuine audience figures and supporting evidence. The admin team reviews the submitted information before the listing is published.
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Followers / subscribers" type="number" placeholder="e.g. 48000" value={subscriberCount} onChange={(e) => setSubscriberCount(e.target.value)} />
              <Input label="Average views per post" type="number" placeholder="e.g. 12500" value={avgViews} onChange={(e) => setAvgViews(e.target.value)} />
              <Input label="Account age (months)" type="number" placeholder="e.g. 24" value={accountAge} onChange={(e) => setAccountAge(e.target.value)} />
              <div className="flex items-end">
                <label className="flex min-h-[42px] w-full items-center gap-2 rounded-xl border border-slate-800 bg-[#0b1217] px-3 text-xs font-semibold text-slate-300">
                  <input type="checkbox" checked={isMonetized} onChange={(e) => setIsMonetized(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
                  Monetized / earning
                </label>
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">Channel description and highlights</label>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Describe the audience, engagement, content topic, and monetization status." className="w-full rounded-xl border border-slate-800 bg-[#0b1217] px-3.5 py-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">Profile picture (optional)</label>
                <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, setProfileImageUrl)} className="w-full text-[10px] text-slate-400 file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-500/10 file:px-3 file:py-2 file:text-[10px] file:font-bold file:text-emerald-300" />
                {profileImageUrl && <span className="block text-[10px] text-emerald-300">Profile image added ✓</span>}
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">Dashboard proof screenshot (optional)</label>
                <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, setOwnershipProofUrl)} className="w-full text-[10px] text-slate-400 file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-500/10 file:px-3 file:py-2 file:text-[10px] file:font-bold file:text-emerald-300" />
                {ownershipProofUrl && <span className="block text-[10px] text-emerald-300">Proof image added ✓</span>}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0b1217] p-3">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Handover contact on your profile</span>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300"><span>{user?.username || 'Username not set'}</span><span>{user?.phone || 'Phone not set'}</span></div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <Input label="Your listing price (ETB) *" type="number" placeholder="e.g. 35000" value={priceETB} onChange={(e) => setPriceETB(e.target.value)} required />
            {priceETB && Number(priceETB) > 0 && (
              <div className="space-y-2 rounded-xl border border-emerald-800/50 bg-[#0b1715] p-3.5 text-xs">
                <div className="flex items-center gap-2 text-emerald-300"><DollarSign className="h-4 w-4" /><strong>Estimated order split</strong></div>
                <div className="flex justify-between text-slate-400"><span>BIRQ GEBEYA marketplace fee (25%)</span><span className="font-mono text-slate-200">{calculatedFee.toLocaleString()} ETB</span></div>
                <div className="flex justify-between font-bold text-emerald-300"><span>Estimated seller payout (75%)</span><span className="font-mono">{calculatedPayout.toLocaleString()} ETB</span></div>
              </div>
            )}
            <div className="rounded-xl border border-slate-800 bg-[#0b1217] p-3.5">
              <div className="mb-1 flex items-center gap-2 text-xs font-bold text-slate-200"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Review and seller permission</div>
              <p className="text-[11px] leading-relaxed text-slate-400">Your listing will be checked for ownership and audience evidence. After approval, buyers can create an order and complete payment for that specific listing.</p>
              <label className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-300">
                <input type="checkbox" checked={acceptedSellerRules} onChange={(e) => setAcceptedSellerRules(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400" />
                <span>I own this channel or have permission from its owner to list and transfer it. The details and audience figures I submitted are accurate.</span>
              </label>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] leading-relaxed text-amber-100/90">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              Payment is linked to each order. Seller payout is processed after the order's payment and handover checks are completed.
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <Button type="button" variant="secondary" size="md" onClick={() => step === 1 ? onClose() : setStep((current) => current - 1)} leftIcon={step === 1 ? undefined : <ChevronLeft className="h-4 w-4" />}>
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          {step < 3 ? (
            <Button type="button" variant="primary" size="md" onClick={handleContinue} leftIcon={<ChevronRight className="h-4 w-4" />}>
              Continue
            </Button>
          ) : (
            <Button type="submit" variant="primary" size="md" isLoading={isSubmitting} leftIcon={<Upload className="h-4 w-4" />}>
              Submit for admin review
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
};
