import React, { useEffect, useState } from 'react';
import { Settings2, Percent } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { useToast } from '../common/Toast';
import { PLATFORM_FEE_PERCENTAGE } from '../../constants';

interface AdminCommissionSettingsProps {
  onRateUpdated: (rate: number) => void;
}

export const AdminCommissionSettings: React.FC<AdminCommissionSettingsProps> = ({ onRateUpdated }) => {
  const { showToast } = useToast();
  const [rate, setRate] = useState(String(PLATFORM_FEE_PERCENTAGE));
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    apiClient.get<{ percentage: number }>('/admin/commission')
      .then((settings) => {
        if (active && Number.isFinite(settings?.percentage)) {
          setRate(String(settings.percentage));
          onRateUpdated(settings.percentage);
        }
      })
      .catch((error: any) => showToast(error.message || 'Could not load the commission setting.', 'error'))
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, []);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const percentage = Number(rate);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 50) {
      showToast('Enter a commission between 0% and 50%.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const saved = await apiClient.post<{ percentage: number }>('/admin/commission', { percentage });
      setRate(String(saved.percentage));
      onRateUpdated(saved.percentage);
      showToast('Commission setting saved.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Could not save the commission setting.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="p-5 rounded-2xl bg-[#121824] border border-slate-800/80 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-300 flex items-center justify-center">
          <Settings2 className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-100">Platform Commission</h3>
          <p className="text-xs text-slate-400">Set the fee applied to new orders. Existing orders keep their recorded amounts.</p>
        </div>
      </div>
      <form onSubmit={handleSave} className="space-y-4">
        <Input
          label="Commission rate (%)"
          type="number"
          value={rate}
          onChange={(event) => setRate(event.target.value)}
          placeholder="5"
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <span className="block text-[10px] uppercase text-slate-500">EMNET fee</span>
            <span className="text-lg font-black text-purple-300">{Number(rate) || 0}%</span>
          </div>
          <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800">
            <span className="block text-[10px] uppercase text-slate-500">Seller share</span>
            <span className="text-lg font-black text-emerald-300">{Math.max(0, 100 - (Number(rate) || 0))}%</span>
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="md" isLoading={isSaving} disabled={isLoading}>
            <Percent className="w-4 h-4 mr-1.5" /> Save Commission
          </Button>
        </div>
      </form>
    </section>
  );
};
