import { apiClient } from "../api/client";
import React, { useState, useEffect } from 'react';
import { 
  DollarSign, 
  ShoppingBag, 
  Store, 
  ShieldCheck, 
  CreditCard, 
  ArrowUpRight, 
  Lock, 
  Clock, 
  PlusCircle, 
  RefreshCw 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Order, Transaction, Listing } from '../types';
import { OrderCard } from '../components/orders/OrderCard';
import { OrderDetailModal } from '../components/orders/OrderDetailModal';
import { DisputeModal } from '../components/orders/DisputeModal';
import { BuyerPaymentModal } from '../components/transactions/BuyerPaymentModal';
import { TransactionHistoryList } from '../components/transactions/TransactionHistoryList';

export interface DashboardViewProps {
  onNavigateToTab: (tab: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigateToTab }) => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(null);
  const [paymentModalTx, setPaymentModalTx] = useState<Transaction | null>(null);
  const [disputeModalOrder, setDisputeModalOrder] = useState<Order | null>(null);

  const loadData = async () => {
    if (!user) return;
    const [userOrders, userTxs] = await Promise.all([
      apiClient.get<Order[]>('/orders'),
      apiClient.get<Transaction[]>('/transactions')
    ]);
    setOrders(userOrders);
    setTransactions(userTxs);

  };

  useEffect(() => {
    loadData();
  }, [user]);

  if (!user) {
    return (
      <div className="p-8 text-center space-y-4 max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-slate-100">Sign In to View Dashboard</h3>
        <p className="text-xs text-slate-400">
          Track your orders, payment status, and channel handovers.
        </p>
      </div>
    );
  }

  // Authoritative calculations
  const pendingOrders = orders.filter((o) => o.status === 'PROCESSING');
  const completedOrders = orders.filter((o) => o.status === 'SUCCESS');
  return (
    <div className="space-y-6 pb-24 text-left max-w-xl mx-auto">
      <div className="grid grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-[#090C14] border border-slate-800/80 space-y-1">
          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Pending Orders</span>
          <span className="text-base sm:text-lg font-black text-slate-100 font-mono">{pendingOrders.length}</span>
          <span className="text-[10px] text-amber-400">Awaiting completion</span>
        </div>
        <div className="p-4 rounded-2xl bg-[#090C14] border border-slate-800/80 space-y-1">
          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Completed Orders</span>
          <span className="text-base sm:text-lg font-black text-amber-400 font-mono">{completedOrders.length}</span>
          <span className="text-[10px] text-slate-400">Completed successfully</span>
        </div>
      </div>

      {/* Active Orders Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-amber-400" />
            <span>Active Escrow Orders</span>
          </h3>
          <button
            type="button"
            onClick={() => onNavigateToTab('orders')}
            className="text-xs text-amber-400 hover:underline font-semibold cursor-pointer"
          >
            View All ({orders.length})
          </button>
        </div>

        {pendingOrders.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#090C14] border border-slate-800 text-center text-xs text-slate-400">
            No active escrow orders at the moment.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingOrders.slice(0, 3).map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                currentUser={user}
                onSelect={(o) => setSelectedOrder(o)}
                onOpenPayment={async (o) => {
                  const tx = await apiClient.get<Transaction | null>(`/transactions/order/${o.id}`);
                  setPaymentModalOrder(o);
                  setPaymentModalTx(tx);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Financial Transactions List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            <span>Payment & Escrow History</span>
          </h3>
          <button
            type="button"
            onClick={loadData}
            className="p-1 rounded text-slate-400 hover:text-slate-200 transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <TransactionHistoryList
          transactions={transactions}
          currentUser={user}
          onSelectTransaction={async (tx) => {
            try {
              const order = await apiClient.get<Order>(`/orders/${tx.orderId}`);
              if (order) setSelectedOrder(order);
            } catch (error) {
              console.error('Failed to load order for transaction:', error);
            }
          }}
        />
      </div>

      {/* Modals */}
      {selectedOrder && (
        <OrderDetailModal
          isOpen={Boolean(selectedOrder)}
          onClose={() => setSelectedOrder(null)}
          order={selectedOrder}
          currentUser={user}
          onOrderUpdated={() => loadData()}
          onOpenPaymentModal={(o, tx) => {
            setSelectedOrder(null);
            setPaymentModalOrder(o);
            setPaymentModalTx(tx);
          }}
          onOpenDisputeModal={(o) => {
            setSelectedOrder(null);
            setDisputeModalOrder(o);
          }}
        />
      )}

      {paymentModalOrder && (
        <BuyerPaymentModal
          isOpen={Boolean(paymentModalOrder)}
          onClose={() => {
            setPaymentModalOrder(null);
            setPaymentModalTx(null);
          }}
          order={paymentModalOrder}
          transaction={paymentModalTx}
          onPaymentSubmitted={() => {
            loadData();
            setPaymentModalOrder(null);
            setPaymentModalTx(null);
          }}
        />
      )}

      {disputeModalOrder && (
        <DisputeModal
          isOpen={Boolean(disputeModalOrder)}
          onClose={() => setDisputeModalOrder(null)}
          order={disputeModalOrder}
          onDisputeRaised={() => {
            loadData();
            setDisputeModalOrder(null);
          }}
        />
      )}


    </div>
  );
};
