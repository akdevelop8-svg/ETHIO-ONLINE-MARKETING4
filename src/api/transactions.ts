import { Router, Response } from 'express';
import { transactionService } from '../services/transactions/transactionService.js';
import { orderService } from '../services/orders/orderService.js';
import { User } from '../types/index.js';
import { requireAuth, AuthRequest } from '../middleware/authMiddleware.js';
import { transactionRateLimiter } from '../middleware/rateLimiter.js';
import { validateReceiptUpload } from '../services/payments/receiptValidator.js';
import { defaultStorageAdapter } from '../services/persistence/index.js';
import { PAYMENT_METHODS_DATA } from '../constants/index.js';

export const transactionsRouter = Router();


// Public list of EOM deposit options. The receiving details are intentionally public.
transactionsRouter.get('/payment-methods', (_req, res: Response) => {
  const saved = defaultStorageAdapter.getAll<any>('payment_methods').find((item) => item.id === 'methods');
  res.setHeader('Cache-Control', 'no-store');
  res.json(saved?.methods || PAYMENT_METHODS_DATA);
});

// Get all transactions for the authenticated user
transactionsRouter.get('/', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    let userTx = [];
    if (user.role === 'ADMIN' || user.authRole === 'admin') {
      userTx = transactionService.getAllTransactionsForAdmin(user);
    } else {
      const buyerTransactions = transactionService.getTransactionsByBuyer(user.id, user);
      const sellerTransactions = transactionService.getTransactionsBySeller(user.id, user);
      userTx = Array.from(new Map([...buyerTransactions, ...sellerTransactions].map((tx) => [tx.id, tx])).values());
    }
    res.json(userTx);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

transactionsRouter.get('/order/:orderId', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const tx = transactionService.getTransactionByOrderId(req.params.orderId, user);
    if (!tx) {
      return res.json(null);
    }

    const isAdmin = user.role === 'ADMIN' || user.authRole === 'admin';
    const isParticipant = user.id === tx.buyerId || user.id === tx.sellerId;
    if (!isAdmin && !isParticipant) {
      return res.status(403).json({ error: 'Unauthorized: Access to this transaction is forbidden.' });
    }

    res.json(tx);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create a transaction authoritatively
transactionsRouter.post('/create', requireAuth, transactionRateLimiter, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    if (user.role !== 'BUYER' && user.role !== 'USER' && user.authRole !== 'admin' && user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only authenticated customers can create transactions.' });
      return;
    }
    const orderId = String(req.body?.orderId || req.body?.order?.id || '').trim();
    if (!orderId) return res.status(400).json({ error: 'A valid existing order ID is required.' });
    const order = orderService.getOrderById(orderId, user);
    if (!order) return res.status(404).json({ error: 'Order not found or access restricted.' });
    const isAdmin = user.role === 'ADMIN' || user.authRole === 'admin';
    if (!isAdmin && order.buyerId !== user.id) {
      return res.status(403).json({ error: 'Only the buyer who created this order can initialize its transaction.' });
    }
    const tx = transactionService.createTransactionForOrder(user, order, order.paymentMethod);
    res.json(tx);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Submit payment with receipt screenshot security validation
transactionsRouter.post('/:id/submit', requireAuth, transactionRateLimiter, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    if (user.role !== 'BUYER' && user.role !== 'USER' && user.authRole !== 'admin' && user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only authenticated customers can submit payment.' });
      return;
    }
    
    const { reference, senderName, proofNotes, proofUrl, paymentMethod } = req.body;

    if (paymentMethod) {
      const savedMethods = defaultStorageAdapter.getAll<any>('payment_methods').find((item) => item.id === 'methods');
      const methods = savedMethods?.methods || PAYMENT_METHODS_DATA;
      const selectedMethod = methods.find((method: any) => method.id === paymentMethod);
      if (!selectedMethod || !selectedMethod.enabled || !selectedMethod.accountNumber) {
        return res.status(400).json({ error: 'This EOM payment method is currently unavailable. Select an enabled option.' });
      }
    }

    // Validate receipt upload security
    const receiptCheck = validateReceiptUpload(proofUrl, proofNotes);
    if (!receiptCheck.isValid) {
      return res.status(400).json({ error: receiptCheck.error });
    }

    const tx = transactionService.submitBuyerPayment(user, req.params.id, {
      paymentReference: reference,
      senderName,
      paymentProofNotes: proofNotes,
      paymentProofUrl: receiptCheck.sanitizedUrl || proofUrl,
      paymentMethod
    });

    res.json(tx);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
