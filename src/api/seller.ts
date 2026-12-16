import { Router, Response } from 'express';
import { sellerService } from '../services/seller/sellerService.js';
import { User } from '../types/index.js';
import { requireAuth, AuthRequest } from '../middleware/authMiddleware.js';

export const sellerRouter = Router();

sellerRouter.post('/payout', requireAuth, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user as User;
    const isAdmin = user.role === 'ADMIN' || user.authRole === 'admin';
    if (!isAdmin && user.role !== 'SELLER' && user.role !== 'USER') {
      return res.status(403).json({ error: 'Only seller accounts can request a payout.' });
    }
    const { amountETB, bankName, accountNumber, accountHolderName } = req.body || {};
    const amount = Number(amountETB);
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Valid payout amount is required.' });
    const method = String(bankName || '').trim().toLowerCase();
    const allowedMethods: Record<string, string> = {
      'cbe': 'Commercial Bank of Ethiopia (CBE)',
      'commercial bank of ethiopia (cbe)': 'Commercial Bank of Ethiopia (CBE)',
      'telebirr': 'Telebirr (Ethio Telecom)',
      'telebirr (ethio telecom)': 'Telebirr (Ethio Telecom)',
      'm-pesa': 'M-Pesa',
      'mpesa': 'M-Pesa'
    };
    const normalizedMethod = allowedMethods[method];
    const cleanAccount = String(accountNumber || '').trim();
    const cleanHolder = String(accountHolderName || '').trim();
    if (!normalizedMethod) return res.status(400).json({ error: 'Seller payouts are supported only through CBE, Telebirr, or M-Pesa.' });
    if (!/^[0-9+()\\s-]{6,40}$/.test(cleanAccount) || !cleanHolder || cleanHolder.length > 100) {
      return res.status(400).json({ error: 'Enter a valid payout account/phone number and account holder name.' });
    }
    const payout = sellerService.requestPayout(user, amount, {
      bankName: normalizedMethod,
      accountNumber: cleanAccount,
      accountHolderName: cleanHolder
    });
    res.json(payout);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
