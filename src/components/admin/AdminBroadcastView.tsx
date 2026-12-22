import React, { useState } from 'react';
import { Megaphone, Send } from 'lucide-react';
import { apiClient } from '../../api/client';
import { useToast } from '../common/Toast';
import { Button } from '../common/Button';

export const AdminBroadcastView: React.FC = () => {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [lastResult, setLastResult] = useState<number | null>(null);

  const sendBroadcast = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending || title.trim().length < 3 || message.trim().length < 3) return;
    setIsSending(true);
    setLastResult(null);
    try {
      const result = await apiClient.post<{ success: boolean; recipients: number }>('/notifications/broadcast', {
        title: title.trim(),
        message: message.trim()
      });
      setLastResult(result.recipients);
      setTitle('');
      setMessage('');
      showToast(`Broadcast sent to ${result.recipients.toLocaleString()} active customer accounts.`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Broadcast could not be sent.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-4 text-left">
      <div className="rounded-2xl border border-slate-800 bg-[#121824] p-5">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-indigo-300" />
          <h3 className="text-sm font-black text-white">Customer Broadcast</h3>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Send an official update to all active customer accounts. Each message is also saved in each customer's private notification inbox. Admins receive a delivery summary.
        </p>
      </div>

      <form onSubmit={sendBroadcast} className="rounded-2xl border border-slate-800 bg-[#121824] p-5 space-y-4">
        <label className="block text-xs font-semibold text-slate-300">
          Notification title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            minLength={3}
            maxLength={120}
            placeholder="For example: Marketplace maintenance update"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-3 text-sm text-white outline-none focus:border-indigo-400"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-300">
          Message
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            required
            minLength={3}
            maxLength={2000}
            rows={5}
            placeholder="Write the update customers should receive..."
            className="mt-1.5 w-full resize-y rounded-xl border border-slate-700 bg-[#070B14] px-3 py-3 text-sm leading-relaxed text-white outline-none focus:border-indigo-400"
          />
          <span className="mt-1 block text-right text-[10px] text-slate-500">{message.length}/2000</span>
        </label>
        <Button type="submit" variant="primary" size="md" fullWidth isLoading={isSending} disabled={title.trim().length < 3 || message.trim().length < 3}>
          <Send className="mr-2 inline h-4 w-4" /> Send to all active customers
        </Button>
        {lastResult !== null && (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
            Broadcast saved for {lastResult.toLocaleString()} active customer accounts.
          </p>
        )}
      </form>
    </div>
  );
};
