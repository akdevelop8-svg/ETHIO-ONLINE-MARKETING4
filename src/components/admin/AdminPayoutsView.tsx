import React, { useEffect, useState } from 'react';
import { apiClient } from '../../api/client';
import { Button } from '../common/Button';
import { EmptyState, LoadingState } from '../common/StateViews';

interface PayoutRequest {
  id: string;
  sellerId: string;
  amountETB: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: 'PENDING' | 'PROCESSING' | 'PAID' | 'FAILED';
  requestedAt: string;
  processedAt?: string;
  processedByAdmin?: string;
  payoutReference?: string;
  adminNotes?: string;
}

export const AdminPayoutsView: React.FC = () => {
  const [requests, setRequests] = useState<PayoutRequest[]>([]);
  const [references, setReferences] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    setIsLoading(true);
    try {
      const data = await apiClient.get<PayoutRequest[]>('/admin/payouts');
      setRequests(Array.isArray(data) ? data : []);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Could not load seller payout requests.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const update = async (request: PayoutRequest, status: PayoutRequest['status']) => {
    if (status === 'PAID' && !references[request.id]?.trim() && !request.payoutReference) {
      setError('Enter the external bank or mobile-money transfer reference before marking a payout as paid.');
      return;
    }
    setBusyId(request.id);
    try {
      await apiClient.post('/admin/payouts/' + request.id + '/status', {
        status,
        notes: notes[request.id] || '',
        payoutReference: references[request.id] || request.payoutReference || ''
      });
      await load();
    } catch (err: any) {
      setError(err.message || 'Could not update payout request.');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) return <LoadingState label="Loading seller payout requests..." />;

  return (
    <div className="space-y-4 text-left">
      <div className="rounded-2xl border border-slate-800 bg-[#121824] p-4">
        <h3 className="text-sm font-bold text-slate-100">Seller Payout Requests</h3>
        <p className="mt-1 text-xs text-slate-400">
          Review the seller's destination details. Transfer funds through the bank or mobile-money provider separately, then enter its reference before marking the request paid.
        </p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
      {requests.length === 0 ? (
        <EmptyState title="No payout requests" description="Seller withdrawal requests will appear here for administrator review." />
      ) : requests.map((request) => (
        <div key={request.id} className="rounded-2xl border border-slate-800 bg-[#101827] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-teal-300">{request.id}</div>
              <div className="mt-1 text-sm font-black text-white">{Number(request.amountETB).toLocaleString()} ETB</div>
              <div className="text-[10px] text-slate-500">Seller ID: {request.sellerId}</div>
            </div>
            <span className={'rounded-lg px-2.5 py-1 text-[10px] font-black ' + (request.status === 'PAID' ? 'bg-emerald-500/10 text-emerald-300' : request.status === 'FAILED' ? 'bg-rose-500/10 text-rose-300' : 'bg-amber-500/10 text-amber-300')}>
              {request.status}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-black/20 p-3 text-xs">
            <div><span className="block text-[10px] text-slate-500">Bank / Provider</span><strong className="text-slate-200">{request.bankName}</strong></div>
            <div><span className="block text-[10px] text-slate-500">Account Holder</span><strong className="text-slate-200">{request.accountHolder}</strong></div>
            <div><span className="block text-[10px] text-slate-500">Account Number</span><strong className="text-slate-200 break-all">{request.accountNumber}</strong></div>
          </div>
          {request.status !== 'PAID' && (
            <>
              <input value={references[request.id] ?? request.payoutReference ?? ''} onChange={(e) => setReferences((v) => ({ ...v, [request.id]: e.target.value }))}
                placeholder="External transfer reference (required for Paid)"
                className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-600" />
              <textarea value={notes[request.id] ?? request.adminNotes ?? ''} onChange={(e) => setNotes((v) => ({ ...v, [request.id]: e.target.value }))}
                placeholder="Admin notes (optional)" rows={2}
                className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-600" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" isLoading={busyId === request.id} onClick={() => update(request, 'PROCESSING')}>Mark Processing</Button>
                <Button size="sm" variant="success" isLoading={busyId === request.id} onClick={() => update(request, 'PAID')}>Confirm Paid</Button>
                <Button size="sm" variant="danger" isLoading={busyId === request.id} onClick={() => update(request, 'FAILED')}>Mark Failed</Button>
              </div>
            </>
          )}
          {request.status === 'PAID' && (
            <p className="text-[10px] text-emerald-300">Reference: {request.payoutReference || 'Not provided'}</p>
          )}
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={load}>Refresh Requests</Button>
    </div>
  );
};