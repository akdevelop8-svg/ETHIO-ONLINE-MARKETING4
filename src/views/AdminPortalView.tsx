import { apiClient } from "../api/client";
import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  CreditCard, 
  ShoppingBag, 
  Store, 
  Users, 
  Activity, 
    Lock, 
  RotateCcw, 
  FileText 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AdminPaymentsView } from '../components/admin/AdminPaymentsView';
import { AdminOrdersView } from '../components/admin/AdminOrdersView';
import { AdminListingsModerationView } from '../components/admin/AdminListingsModerationView';
import { AdminUsersView } from '../components/admin/AdminUsersView';
import { AdminAuditLogView } from '../components/admin/AdminAuditLogView';
import { AdminDisputesView } from '../components/admin/AdminDisputesView';
import { AdminPayoutsView } from '../components/admin/AdminPayoutsView';
import { AdminBroadcastView } from '../components/admin/AdminBroadcastView';
import { Tabs } from '../components/common/Tabs';
import { Button } from '../components/common/Button';
import { PAYMENT_METHODS_DATA } from '../constants';
import { PaymentMethodIcon } from '../components/common/PaymentIcons';

interface AdminPaymentMethod {
  id: string;
  name: string;
  description: string;
  accountNumber: string;
  accountName: string;
  enabled: boolean;
}

export const AdminPortalView: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'payments' | 'listings' | 'orders' | 'disputes' | 'users' | 'audit' | 'site' | 'payouts' | 'broadcast'>('payments');
  const [transactions, setTransactions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [disputesCount, setDisputesCount] = useState<number>(0);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [isUpdatingSite, setIsUpdatingSite] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<AdminPaymentMethod[]>(PAYMENT_METHODS_DATA);
  const [isSavingPayments, setIsSavingPayments] = useState(false);
  const [paymentSettingsMessage, setPaymentSettingsMessage] = useState('');

  const loadAdminData = async () => {
    if (!user) return;
    try {
      const allTx = await apiClient.get<any[]>('/admin/transactions');
      const allOrders = await apiClient.get<any[]>('/admin/orders');
      const allListings = await apiClient.get<any[]>('/admin/listings');
      const allUsers = await apiClient.get<any[]>('/admin/users');
      const allDisputes = await apiClient.get<any[]>('/admin/disputes');
      const siteSettings = await apiClient.get<{ maintenanceMode: boolean }>('/admin/site-settings');
      const paymentSettings = await apiClient.get<AdminPaymentMethod[]>('/admin/payment-methods');
      setMaintenanceMode(Boolean(siteSettings.maintenanceMode));
      if (Array.isArray(paymentSettings)) setPaymentMethods(paymentSettings);

      setTransactions(allTx);
      setOrders(allOrders);
      setListings(allListings);
      setUsers(allUsers);
      setDisputesCount(allDisputes.filter((d: any) => d.status === 'OPEN' || d.status === 'UNDER_MEDIATION' || d.status === 'EVIDENCE_REQUESTED').length);
    } catch (err) {
      console.error('Failed to load admin data:', err);
    }
  };

  const handleToggleMaintenance = async () => {
    setIsUpdatingSite(true);
    try {
      const result = await apiClient.post<{ maintenanceMode: boolean }>('/admin/site-settings/maintenance', {
        enabled: !maintenanceMode,
        message: 'EOM is temporarily paused for maintenance. Please try again later.'
      });
      setMaintenanceMode(Boolean(result.maintenanceMode));
    } catch (err: any) {
      console.error('Could not change website availability:', err);
    } finally {
      setIsUpdatingSite(false);
    }
  };

  const savePaymentMethods = async () => {
    setIsSavingPayments(true);
    setPaymentSettingsMessage('');
    try {
      const result = await apiClient.post<{ methods: AdminPaymentMethod[] }>('/admin/payment-methods', { methods: paymentMethods });
      setPaymentMethods(result.methods);
      setPaymentSettingsMessage('Payment account settings saved successfully.');
    } catch (err: any) {
      setPaymentSettingsMessage(err.message || 'Payment settings could not be saved.');
    } finally {
      setIsSavingPayments(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [user]);

  if (!user || (user.authRole !== 'admin' && user.role !== 'ADMIN')) {
    return (
      <div className="p-8 text-center space-y-4 max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-slate-100">Admin Authorization Required</h3>
        <p className="text-xs text-slate-400">
          This portal is available to every authorized EOM administrator. All administrators have equal access to payment verification, receiving-account settings, moderation, disputes, payouts, and website controls.
        </p>
      </div>
    );
  }

  const tabs = [
    { id: 'payments', label: `Payments (${transactions.filter((t) => t.status === 'PAYMENT_SUBMITTED').length})` },
    { id: 'payouts', label: 'Seller Payouts' },
    { id: 'disputes', label: `Disputes (${disputesCount})` },
    { id: 'listings', label: `Moderation (${listings.filter((l) => l.moderationStatus === 'PENDING_REVIEW').length})` },
    { id: 'orders', label: `Orders (${orders.filter((o) => o.status === 'PROCESSING').length})` },
    { id: 'users', label: `Users (${users.length})` },
    { id: 'audit', label: 'Audit Trail' },
    { id: 'site', label: 'Site & Payment Settings' },
    { id: 'broadcast', label: 'Broadcast' }
  ];

  return (
    <div className="space-y-6 pb-24 text-left max-w-xl mx-auto">
      {/* Admin Tabs */}
      <Tabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={(tabId) => setActiveTab(tabId as any)}
      />

      {/* Tab Panels */}
      {activeTab === 'payouts' && <AdminPayoutsView />}

      {activeTab === 'payments' && (
        <AdminPaymentsView
          currentUser={user}
          transactions={transactions}
          onTransactionsUpdated={loadAdminData}
        />
      )}

      {activeTab === 'disputes' && (
        <AdminDisputesView
          currentUser={user}
          onDisputesUpdated={loadAdminData}
        />
      )}

      {activeTab === 'listings' && (
        <AdminListingsModerationView
          listings={listings}
          currentUser={user}
          onListingUpdated={loadAdminData}
        />
      )}

      {activeTab === 'orders' && (
        <AdminOrdersView
          currentUser={user}
          orders={orders}
          onOrdersUpdated={loadAdminData}
        />
      )}

      {activeTab === 'users' && (
        <AdminUsersView
          currentUser={user}
          users={users}
          onUsersUpdated={loadAdminData}
        />
      )}

      {activeTab === 'audit' && (
        <AdminAuditLogView currentUser={user} />
      )}

      {activeTab === 'broadcast' && <AdminBroadcastView />}

      {activeTab === 'site' && (
        <>
        <div className="rounded-2xl border border-slate-800 bg-[#121824] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-100">Website Availability</h3>
            <p className="mt-1 text-xs text-slate-400">Pause the public marketplace during maintenance. Admin sign-in and administrator controls remain available.</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-black/20 p-4 flex items-center justify-between gap-3">
            <div>
              <span className="block text-xs font-bold text-slate-200">Public site status</span>
              <span className={'mt-1 block text-xs font-semibold ' + (maintenanceMode ? 'text-amber-300' : 'text-emerald-300')}>
                {maintenanceMode ? 'Paused for maintenance' : 'Online'}
              </span>
            </div>
            <Button variant={maintenanceMode ? 'success' : 'danger'} size="sm" isLoading={isUpdatingSite} onClick={handleToggleMaintenance}>
              {maintenanceMode ? 'Resume Website' : 'Pause Website'}
            </Button>
          </div>
          <p className="text-[10px] text-slate-500">All pause/resume changes are recorded in the administrator audit trail.</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#121824] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-100">Payment Methods & Receiving Accounts</h3>
            <p className="mt-1 text-xs text-slate-400">Every administrator can enable or disable a method and update its receiving phone/account number, account holder, display name, and instructions. Changes apply to new payment instructions; existing transactions keep their original selected method.</p>
          </div>
          <div className="space-y-3">
            {paymentMethods.map((method) => (
              <div key={method.id} className="rounded-xl border border-slate-800 bg-black/20 p-3 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <PaymentMethodIcon method={method.id} className="h-10 w-14 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100">{method.name}</div>
                      <div className="text-[10px] text-slate-500">{method.description}</div>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <input type="checkbox" checked={method.enabled} onChange={(event) => setPaymentMethods((current) => current.map((item) => item.id === method.id ? { ...item, enabled: event.target.checked } : item))} />
                    Enabled
                  </label>
                </div>
                <label className="block text-[10px] font-semibold text-slate-400">
                  Display Name
                  <input value={method.name} onChange={(event) => setPaymentMethods((current) => current.map((item) => item.id === method.id ? { ...item, name: event.target.value } : item))} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-slate-100" />
                </label>
                <label className="block text-[10px] font-semibold text-slate-400">
                  Description
                  <input value={method.description} onChange={(event) => setPaymentMethods((current) => current.map((item) => item.id === method.id ? { ...item, description: event.target.value } : item))} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-slate-100" />
                </label>
                <label className="block text-[10px] font-semibold text-slate-400">
                  Receiving Account / Phone Number
                  <input value={method.accountNumber} onChange={(event) => setPaymentMethods((current) => current.map((item) => item.id === method.id ? { ...item, accountNumber: event.target.value } : item))} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-slate-100" placeholder="Enter account or mobile number" />
                </label>
                <label className="block text-[10px] font-semibold text-slate-400">
                  Account Holder
                  <input value={method.accountName} onChange={(event) => setPaymentMethods((current) => current.map((item) => item.id === method.id ? { ...item, accountName: event.target.value } : item))} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-slate-100" placeholder="Account holder name" />
                </label>
              </div>
            ))}
          </div>
          {paymentSettingsMessage && <p className="text-xs text-slate-300">{paymentSettingsMessage}</p>}
          <div className="flex justify-end">
            <Button variant="primary" size="md" isLoading={isSavingPayments} onClick={savePaymentMethods}>Save Payment Methods</Button>
          </div>
          <p className="text-[10px] text-slate-500">All administrators can manage these settings equally. Changes are saved in the EOM settings store and recorded in the admin audit log. Verify the receiving account independently before enabling a method.</p>
        </div>
        </>
      )}
    </div>
  );
};
