import React, { useEffect, useState } from 'react';
import { apiClient } from '../../api/client';
import { Button } from '../common/Button';
import { EmptyState, LoadingState } from '../common/StateViews';

interface EscrowPayout {
  id: string;
  transactionNumber: string;
  orderNumber: string;
  listingTitle: string;
  sellerName: string;
  sellerPayoutETB: number;
}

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
  const [escrowPayouts, setEscrowPayouts] = useState<EscrowPayout[]>([]);
  const [escrowDetails, setEscrowDetails] = useState<Record<string, { bank: string; number: string; holder: string; reference: string }>>({});
  const [references, setReferences] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    setIsLoading(true);
    try {
      const [data, escrow] = await Promise.all([
        apiClient.get<PayoutRequest[]>('/admin/payouts'),
        apiClient.get<EscrowPayout[]>('/admin/escrow-payouts')
      ]);
      setRequests(Array.isArray(data) ? data : []);
      setEscrowPayouts(Array.isArray(escrow) ? escrow : []);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Could not load seller payout requests.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const recordEscrowPayout = async (tx: EscrowPayout) => {
    const details = escrowDetails[tx.id];
    if (!details || !details.bank.trim() || !details.number.trim() || !details.holder.trim() || !details.reference.trim()) {
      setError('Complete all payout destination fields and enter the real external transfer reference.');
      return;
    }
    setBusyId(tx.id);
    try {
      await apiClient.post('/admin/transactions/' + tx.id + '/payout', {
        accountBank: details.bank,
        accountNumber: details.number,
        accountHolder: details.holder,
        payoutReference: details.reference
      });
      await load();
    } catch (err: any) {
      setError(err.message || 'Could not record escrow payout.');
    } finally {
      setBusyId(null);
    }
  };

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
        <h3 className="text-sm font-bold text-slate-100">Escrow Seller Payouts</h3>
        <p className="mt-1 text-xs text-slate-400">Only completed orders appear here. After the external transfer is actually made, record its real bank/mobile-money reference to mark the seller payout paid.</p>
      </div>
      {escrowPayouts.length === 0 ? (
        <EmptyState title="No escrow payouts waiting" description="Completed orders awaiting seller settlement will appear here." />
      ) : escrowPayouts.map((tx) => {
        const details = escrowDetails[tx.id] || { bank: '', number: '', holder: tx.sellerName || '', reference: '' };
        const setField = (field: 'bank' | 'number' | 'holder' | 'reference', value: string) => {
          setEscrowDetails((current) => ({
            ...current,
            [tx.id]: { ...(current[tx.id] || { bank: '', number: '', holder: tx.sellerName || '', reference: '' }), [field]: value }
          }));
        };
        return (
          <div key={tx.id} className="rounded-2xl border border-amber-500/20 bg-[#101827] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold text-amber-300">{tx.transactionNumber} · {tx.orderNumber}</div>
                <h4 className="mt-1 text-sm font-bold text-white">{tx.listingTitle}</h4>
                <p className="text-xs text-slate-400">Seller: {tx.sellerName}</p>
              </div>
              <strong className="whitespace-nowrap text-sm text-emerald-300">{Number(tx.sellerPayoutETB).toLocaleString()} ETB</strong>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select value={details.bank} onChange={(e) => setField('bank', e.target.value)} className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2.5 text-xs text-slate-100">
                <option value="">Select payout method</option>
                <option value="Commercial Bank of Ethiopia (CBE)">CBE</option>
                <option value="Telebirr (Ethio Telecom)">Telebirr</option>
                <option value="M-Pesa">M-Pesa</option>
              </select>
              <input value={details.holder} onChange={(e) => setField('holder', e.target.value)} placeholder="Account holder" className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2.5 text-xs text-slate-100" />
              <input value={details.number} onChange={(e) => setField('number', e.target.value)} placeholder="Account number / phone" className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2.5 text-xs text-slate-100" />
              <input value={details.reference} onChange={(e) => setField('reference', e.target.value)} placeholder="Actual external transfer reference" className="w-full rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2.5 text-xs text-slate-100" />
            </div>
            <Button size="sm" variant="success" isLoading={busyId === tx.id} onClick={() => recordEscrowPayout(tx)}>Record Seller Transfer as Paid</Button>
          </div>
        );
      })}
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