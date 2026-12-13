/**
 * EOM Server-Authoritative Transaction & Payment Management Service
 * Phase 8: Transaction Processing, Escrow Verification, Seller Payouts & Refunds
 *
 * CRITICAL ARCHITECTURAL RULE:
 * The client is never authoritative for financial calculations or status transitions.
 * - Commission is computed from the administrator-configured platform rate
 * - Seller payout is the remaining order amount
 * - Transitions (PAYMENT_VERIFIED, COMPLETED, REFUNDED) strictly require authenticated authorization
 */

import { 
  Transaction, 
  TransactionStatus, 
  PaymentVerificationStatus, 
  PaymentMethodType, 
  Order, 
  User, 
  EscrowStatus, 
  PayoutStatus,
  TransactionRefundRecord,
  SellerPayoutRecord
} from '../../types/index.js';
import { OFFICIAL_ESCROW_ACCOUNTS } from '../../constants/index.js';
import { platformSettingsService } from '../platformSettings.js';
import { authService } from '../auth/authService.js';
import { auditService } from '../audit/auditService.js';
import { notificationService } from '../notifications/notificationService.js';
import { listingService } from '../marketplace/listingService.js';
import { 
  transactionRepository, 
  paymentVerificationRepository,
  TransactionRepository,
  PaymentVerificationRepository
} from '../persistence/index.js';
import { PaymentVerificationEngine } from '../payments/paymentVerification.js';
import { PaymentProviderRegistry } from '../payments/paymentProvider.js';

const STORAGE_TRANSACTIONS_KEY = 'eom_transactions_vault_v1';

export class TransactionService {
  private txRepo: TransactionRepository;
  private pvRepo: PaymentVerificationRepository;
  private transactions: Transaction[] = [];
  private isInitialized = false;

  constructor(
    txRepo: TransactionRepository = transactionRepository,
    pvRepo: PaymentVerificationRepository = paymentVerificationRepository
  ) {
    this.txRepo = txRepo;
    this.pvRepo = pvRepo;
    this.init();
  }

  private init(): void {
    if (this.isInitialized) return;
    try {
      this.transactions = this.txRepo.findAll();
      this.isInitialized = true;
    } catch {
      this.transactions = [];
      this.isInitialized = true;
    }
  }

  private persist(): void {
    try {
      this.txRepo.saveAll(this.transactions);
    } catch {
      // Storage save fallback
    }
  }

  /**
   * Reset local storage state (for testing/cleanup)
   */
  public resetToDefaults(): void {
    this.transactions = [];
    this.persist();
  }

  /**
   * Authoritative Transaction Creation linked to an Escrow Order
   * Computes the configured platform commission and seller payout authoritatively from the listing price.
   * Client-passed amounts or fee overrides are strictly ignored.
   */
  public createTransactionForOrder(
    buyer: User,
    order: Order,
    paymentMethod: PaymentMethodType = 'TELEBIRR'
  ): Transaction {
    if (!buyer || !buyer.id) {
      throw new Error('Authentication required: You must be logged in to initiate a transaction.');
    }
    this.init();

    // Prevent duplicate active transaction for the same order
    const existingTx = this.transactions.find(
      (t) => t.orderId === order.id && t.status !== 'CANCELLED' && t.status !== 'FAILED'
    );
    if (existingTx) {
      return existingTx;
    }

    // Authoritatively resolve listing price to prevent client tampering
    const rawListing = listingService.getRawListingById(order.listingId);
    const amountETB = rawListing ? Number(rawListing.priceETB) : Number(order.amountETB);
    
    // Authoritative math
    const platformFeeETB = Math.round((amountETB * platformSettingsService.getCommissionRate()) / 100);
    const sellerPayoutETB = amountETB - platformFeeETB;
    const timestamp = new Date().toISOString();
    const transactionNumber = `EMNET-TX-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const escrowAccount = OFFICIAL_ESCROW_ACCOUNTS[paymentMethod] || OFFICIAL_ESCROW_ACCOUNTS.TELEBIRR;

    const newTx: Transaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      transactionNumber,
      orderId: order.id,
      orderNumber: order.orderNumber,
      listingId: order.listingId,
      listingTitle: order.listingTitle,
      platform: order.platform,
      buyerId: buyer.id,
      buyerName: buyer.fullName || buyer.username || buyer.email,
      buyerEmail: buyer.email,
      buyerPhone: buyer.phone || order.buyerPhone,
      buyerTelegram: buyer.username || order.buyerTelegram,
      sellerId: order.sellerId,
      sellerName: order.sellerName,
      sellerEmail: order.sellerEmail,
      sellerPhone: order.sellerPhone,
      sellerTelegram: order.sellerTelegram,
      amountETB,
      platformFeeETB,
      sellerPayoutETB,
      currency: 'ETB',
      paymentMethod,
      paymentDestinationAccount: `${escrowAccount.name} (${escrowAccount.accountNumber})`,
      status: 'PAYMENT_PENDING',
      verificationStatus: 'PENDING_SUBMISSION',
      escrowStatus: 'HELD',
      payoutStatus: 'PENDING',
      createdAt: timestamp,
      updatedAt: timestamp
    };

    this.transactions.unshift(newTx);
    this.persist();

    // Audit log
    auditService.log({
      actorId: buyer.id,
      actorName: buyer.fullName || buyer.email,
      actorRole: buyer.role || 'BUYER',
      action: 'TRANSACTION_CREATED',
      entityType: 'TRANSACTION',
      entityId: newTx.id,
      details: `Created order payment record #${newTx.transactionNumber} for ${newTx.amountETB.toLocaleString()} ETB via ${paymentMethod}.`,
      metadata: { orderId: order.id, listingId: order.listingId, amountETB }
    });

    return newTx;
  }

  /**
   * Buyer Submits Payment Reference & Proof for Escrow Verification
   */
  public submitBuyerPayment(
    actor: User,
    transactionId: string,
    details: {
      paymentReference: string;
      senderName?: string;
      paymentProofUrl?: string;
      paymentProofNotes?: string;
      paymentMethod?: PaymentMethodType;
    }
  ): Transaction {
    if (!actor || !actor.id) {
      throw new Error('Authentication required.');
    }
    const cleanedRef = details.paymentReference.trim();
    if (!cleanedRef) {
      throw new Error('Transaction reference or confirmation code is required.');
    }

    this.init();
    const tx = this.transactions.find(
      (t) => t.id === transactionId || t.transactionNumber === transactionId || t.orderId === transactionId
    );

    if (!tx) {
      throw new Error(`Transaction ${transactionId} not found.`);
    }

    // Enforce Reference Reuse Protection across different orders
    const duplicateTx = this.transactions.find(
      (t) => t.id !== tx.id && t.orderId !== tx.orderId && t.paymentReference && t.paymentReference.trim().toUpperCase() === cleanedRef.toUpperCase()
    );
    if (duplicateTx) {
      throw new Error(`Payment reference "${cleanedRef}" has already been used for another order (${duplicateTx.orderNumber}). Reference reuse is strictly prohibited.`);
    }

    // Validate reference format with provider adapter
    const targetMethod = details.paymentMethod || tx.paymentMethod;
    const adapter = PaymentProviderRegistry.getAdapter(targetMethod);
    const refCheck = adapter.validateReference(cleanedRef);
    if (!refCheck.isValid) {
      throw new Error(`Invalid payment reference format for ${targetMethod}: ${refCheck.error}`);
    }

    const isAdmin = actor.authRole === 'admin' || actor.role === 'ADMIN';
    if (!isAdmin && actor.id !== tx.buyerId) {
      throw new Error('Unauthorized: Only the buyer or an admin can submit payment details for this transaction.');
    }

    if (tx.status === 'COMPLETED') {
      throw new Error('Cannot submit payment for an already completed transaction.');
    }

    if (tx.status === 'CANCELLED' || tx.status === 'REFUNDED') {
      throw new Error(`Cannot submit payment for a ${tx.status.toLowerCase()} transaction.`);
    }

    if (tx.status === 'PAYMENT_VERIFIED') {
      throw new Error('Payment has already been verified for this order.');
    }

    const isResubmission = tx.status === 'PAYMENT_SUBMITTED';

    const timestamp = new Date().toISOString();
    tx.paymentReference = details.paymentReference.trim();
    if (details.senderName) tx.senderName = details.senderName.trim();
    if (details.paymentProofUrl) tx.paymentProofUrl = details.paymentProofUrl.trim();
    if (details.paymentProofNotes) tx.paymentProofNotes = details.paymentProofNotes.trim();
    if (details.paymentMethod) {
      tx.paymentMethod = details.paymentMethod;
      const escrowAccount = OFFICIAL_ESCROW_ACCOUNTS[details.paymentMethod];
      if (escrowAccount) {
        tx.paymentDestinationAccount = `${escrowAccount.name} (${escrowAccount.accountNumber})`;
      }
    }

    tx.status = 'PAYMENT_SUBMITTED';
    tx.verificationStatus = 'SUBMITTED';
    tx.submittedAt = timestamp;
    tx.updatedAt = timestamp;

    let pvr = this.pvRepo.findByTransactionId(tx.id);
    if (!pvr) {
      pvr = PaymentVerificationEngine.createPendingRecord({
        transactionId: tx.id,
        orderId: tx.orderId,
        orderNumber: tx.orderNumber,
        paymentMethod: tx.paymentMethod,
        claimedAmountETB: tx.amountETB
      });
    }
    PaymentVerificationEngine.assertValidTransition(pvr.status, 'SUBMITTED');
    pvr.status = 'SUBMITTED';
    pvr.referenceNumber = tx.paymentReference;
    if (tx.senderName) pvr.senderName = tx.senderName;
    pvr.proofNotes = tx.paymentProofNotes;
    pvr.proofUrl = tx.paymentProofUrl;
    pvr.updatedAt = timestamp;
    this.pvRepo.save(pvr);

    this.persist();

    // Audit log
    auditService.log({
      actorId: actor.id,
      actorName: actor.fullName || actor.email,
      actorRole: actor.role || 'BUYER',
      action: 'PAYMENT_SUBMITTED',
      entityType: 'PAYMENT',
      entityId: tx.id,
      details: `Buyer ${isResubmission ? 're-submitted' : 'submitted'} payment ref "${tx.paymentReference}" for transaction #${tx.transactionNumber} (${tx.amountETB.toLocaleString()} ETB).`,
      metadata: { transactionNumber: tx.transactionNumber, orderId: tx.orderId, isResubmission }
    });

    if (!isResubmission) {
      // Notify Buyer
      notificationService.dispatch({
        targetUserId: tx.buyerId,
        type: 'PAYMENT_SUBMITTED',
        title: 'Payment Submitted for Verification',
        message: `Your payment reference "${tx.paymentReference}" for order #${tx.orderNumber} has been received. Order-specific payment review is underway.`,
        referenceId: tx.id,
        referenceType: 'transaction'
      });

      // Notify Admin
      notificationService.dispatch({
        targetUserId: 'ADMIN',
        type: 'PAYMENT_SUBMITTED',
        title: 'New Order Payment Proof Submitted',
        message: `Buyer ${tx.buyerName} submitted ref "${tx.paymentReference}" for ${tx.amountETB.toLocaleString()} ETB (Order #${tx.orderNumber}).`,
        referenceId: tx.id,
        referenceType: 'transaction'
      });
    }

    return tx;
  }

  /**
   * ADMIN: Verify Buyer Payment
   * Records payment verification and advances the order to ownership handover
   */
  public verifyPaymentAsAdmin(
    admin: User,
    transactionId: string,
    options?: { adminNotes?: string }
  ): Transaction {
    const authCheck = authService.checkAdminAccess(admin);
    if (!authCheck.granted) {
      throw new Error(`Unauthorized: Admin privileges required (${authCheck.reason || 'FORBIDDEN'}).`);
    }

    this.init();
    const tx = this.transactions.find(
      (t) => t.id === transactionId || t.transactionNumber === transactionId || t.orderId === transactionId
    );

    if (!tx) {
      throw new Error(`Transaction ${transactionId} not found.`);
    }

    if (tx.status === 'COMPLETED') {
      return tx;
    }
    
    if (tx.status === 'CANCELLED' || tx.status === 'REFUNDED' || tx.status === 'FAILED') {
      throw new Error(`Cannot verify payment for a ${tx.status.toLowerCase()} transaction.`);
    }

    if (tx.status !== 'PAYMENT_SUBMITTED' && tx.status !== 'PAYMENT_PENDING') {
       throw new Error(`Cannot verify payment: unexpected status ${tx.status}.`);
    }

    const timestamp = new Date().toISOString();
    tx.status = 'PAYMENT_VERIFIED';
    tx.verificationStatus = 'VERIFIED';
    tx.escrowStatus = 'HELD';
    tx.verifiedAt = timestamp;
    tx.verifiedByAdmin = admin.fullName || admin.username || '@mr_ebek';
    if (options?.adminNotes) {
      tx.adminNotes = options.adminNotes;
    }
    tx.updatedAt = timestamp;

    // Issue a durable buyer handover ticket exactly once after payment verification.
    if (!tx.purchaseTicket) {
      tx.purchaseTicket = {
        ticketId: `EMNET-TKT-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`,
        orderId: tx.orderId,
        orderNumber: tx.orderNumber,
        transactionId: tx.id,
        listingId: tx.listingId,
        listingTitle: tx.listingTitle,
        platform: tx.platform,
        buyerId: tx.buyerId,
        buyerName: tx.buyerName,
        instructions: 'Keep this order record for your reference and use the in-app support flow to coordinate approved ownership steps. Never share passwords, OTPs, or recovery codes.',
        admins: [
          { name: 'Operations Administrator', telegram: '@mr_ebek' },
          { name: 'Operations & Moderation Admin', telegram: '@EXO_SMM' }
        ],
        issuedAt: timestamp,
        status: 'ACTIVE'
      };
    }

    let pvr = this.pvRepo.findByTransactionId(tx.id);
    if (!pvr) {
      pvr = PaymentVerificationEngine.createPendingRecord({
        transactionId: tx.id,
        orderId: tx.orderId,
        orderNumber: tx.orderNumber,
        paymentMethod: tx.paymentMethod,
        claimedAmountETB: tx.amountETB
      });
    }
    PaymentVerificationEngine.assertValidTransition(pvr.status, 'VERIFIED');
    pvr.status = 'VERIFIED';
    pvr.verifiedByAdminId = admin.id;
    pvr.verifiedAt = timestamp;
    pvr.updatedAt = timestamp;
    this.pvRepo.save(pvr);

    this.persist();

    // Audit log
    auditService.log({
      actorId: admin.id,
      actorName: admin.fullName || admin.email,
      actorRole: 'ADMIN',
      action: 'PAYMENT_VERIFIED',
      entityType: 'PAYMENT',
      entityId: tx.id,
      details: `Admin ${tx.verifiedByAdmin} verified the order payment for #${tx.transactionNumber} (${tx.amountETB.toLocaleString()} ETB).`,
      metadata: { transactionNumber: tx.transactionNumber, orderId: tx.orderId }
    });

    // Notify Buyer
    notificationService.dispatch({
      targetUserId: tx.buyerId,
      type: 'PAYMENT_VERIFIED',
      title: 'Order Payment Verified',
      message: `Your order payment of ${tx.amountETB.toLocaleString()} ETB has been verified for order ${tx.orderNumber}. Your order support record ${tx.purchaseTicket?.ticketId || ''} is ready. Use the order support flow for approved ownership steps. Never share passwords, OTPs, or recovery codes.`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    // Notify Seller
    notificationService.dispatch({
      targetUserId: tx.sellerId,
      type: 'PAYMENT_VERIFIED',
      title: 'Order Payment Verified',
      message: `Payment for "${tx.listingTitle}" is verified for this order. Coordinate permitted ownership changes through the order support process. Never request passwords, OTPs, or recovery codes.`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    return tx;
  }

  /**
   * ADMIN: Reject Buyer Payment with clear reason
   */
  public rejectPaymentAsAdmin(
    admin: User,
    transactionId: string,
    reason: string,
    adminNotes?: string
  ): Transaction {
    const authCheck = authService.checkAdminAccess(admin);
    if (!authCheck.granted) {
      throw new Error(`Unauthorized: Admin privileges required (${authCheck.reason || 'FORBIDDEN'}).`);
    }

    if (!reason || !reason.trim()) {
      throw new Error('Rejection reason is required.');
    }

    this.init();
    const tx = this.transactions.find(
      (t) => t.id === transactionId || t.transactionNumber === transactionId || t.orderId === transactionId
    );

    if (!tx) {
      throw new Error(`Transaction ${transactionId} not found.`);
    }

    if (tx.status === 'FAILED' || tx.verificationStatus === 'REJECTED') {
      return tx; // already rejected
    }

    if (tx.status === 'COMPLETED' || tx.status === 'REFUNDED' || tx.status === 'PAYMENT_VERIFIED') {
      throw new Error(`Cannot reject payment for a ${tx.status.toLowerCase()} transaction.`);
    }

    const timestamp = new Date().toISOString();
    tx.status = 'FAILED';
    tx.verificationStatus = 'REJECTED';
    tx.rejectionReason = reason.trim();
    if (adminNotes) tx.adminNotes = adminNotes.trim();
    tx.updatedAt = timestamp;

    let pvr = this.pvRepo.findByTransactionId(tx.id);
    if (!pvr) {
      pvr = PaymentVerificationEngine.createPendingRecord({
        transactionId: tx.id,
        orderId: tx.orderId,
        orderNumber: tx.orderNumber,
        paymentMethod: tx.paymentMethod,
        claimedAmountETB: tx.amountETB
      });
    }
    PaymentVerificationEngine.assertValidTransition(pvr.status, 'REJECTED');
    pvr.status = 'REJECTED';
    pvr.rejectionReason = reason.trim();
    pvr.updatedAt = timestamp;
    this.pvRepo.save(pvr);

    this.persist();

    // Audit log
    auditService.log({
      actorId: admin.id,
      actorName: admin.fullName || admin.email,
      actorRole: 'ADMIN',
      action: 'PAYMENT_REJECTED',
      entityType: 'PAYMENT',
      entityId: tx.id,
      details: `Admin rejected payment submission for #${tx.transactionNumber}. Reason: ${reason}`,
      metadata: { transactionNumber: tx.transactionNumber, reason }
    });

    // Notify Buyer
    notificationService.dispatch({
      targetUserId: tx.buyerId,
      type: 'PAYMENT_REJECTED',
      title: 'Payment Verification Action Needed',
      message: `Your payment for order #${tx.orderNumber} could not be verified: "${reason}". Please submit a valid reference code or contact support.`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    return tx;
  }

  /**
   * Complete Transaction & Disburse Seller Payout
   * Triggered upon buyer confirmation of channel receipt or admin completion
   */
  public completeTransactionAndReleaseEscrow(
    actor: User,
    transactionIdOrOrderId: string,
    payoutAccount?: { accountBank: string; accountNumber: string; accountHolder: string }
  ): Transaction {
    if (!actor || !actor.id) {
      throw new Error('Authentication required.');
    }
    this.init();

    const tx = this.transactions.find(
      (t) => t.id === transactionIdOrOrderId || t.transactionNumber === transactionIdOrOrderId || t.orderId === transactionIdOrOrderId
    );

    if (!tx) {
      throw new Error(`Transaction not found.`);
    }

    const isAdmin = actor.authRole === 'admin' || actor.role === 'ADMIN';
    const isBuyer = actor.id === tx.buyerId;

    if (!isAdmin && !isBuyer) {
      throw new Error('Unauthorized: Only the buyer or an admin can finalize this transaction.');
    }

    if (tx.status === 'COMPLETED') {
      return tx; // Already completed
    }

    if (tx.escrowStatus === 'DISPUTED') {
      throw new Error('Seller payout is paused while a dispute is active. An administrator must review the dispute first.');
    }

    if (tx.status === 'CANCELLED' || tx.status === 'REFUNDED' || tx.status === 'FAILED') {
      throw new Error(`Cannot process seller payout for a ${tx.status.toLowerCase()} transaction.`);
    }

    if (tx.status === 'PAYMENT_PENDING' || tx.verificationStatus !== 'VERIFIED') {
      throw new Error(
        `Cannot process seller payout: an administrator must verify the order payment first (current verification status: ${tx.verificationStatus}).`
      );
    }

    const timestamp = new Date().toISOString();
    tx.status = 'COMPLETED';
    tx.escrowStatus = 'RELEASED';
    tx.payoutStatus = 'PROCESSING';
    tx.completedAt = timestamp;

    if (payoutAccount) {
      tx.payoutDetails = {
        accountBank: payoutAccount.accountBank,
        accountNumber: payoutAccount.accountNumber,
        accountHolder: payoutAccount.accountHolder,
        payoutAmountETB: tx.sellerPayoutETB,
      };
    } else if (!tx.payoutDetails) {
      tx.payoutDetails = {
        accountBank: 'Seller Designated Account',
        accountNumber: tx.sellerPhone || 'On File',
        accountHolder: tx.sellerName,
        payoutAmountETB: tx.sellerPayoutETB,
      };
    }

    tx.updatedAt = timestamp;
    this.persist();

    // Audit log
    auditService.log({
      actorId: actor.id,
      actorName: actor.fullName || actor.email,
      actorRole: isAdmin ? 'ADMIN' : 'BUYER',
      action: 'PAYOUT_REQUESTED',
      entityType: 'PAYOUT',
      entityId: tx.id,
      details: `Seller payout of ${tx.sellerPayoutETB.toLocaleString()} ETB is pending manual transfer confirmation for transaction #${tx.transactionNumber}.`,
      metadata: { transactionNumber: tx.transactionNumber, sellerPayoutETB: tx.sellerPayoutETB, platformFeeETB: tx.platformFeeETB }
    });

    // Notify Seller
    notificationService.dispatch({
      targetUserId: tx.sellerId,
      type: 'PAYMENT_PENDING',
      title: 'Seller Payout Pending',
      message: `Seller payout of ${tx.sellerPayoutETB.toLocaleString()} ETB is awaiting administrator transfer confirmation for "${tx.listingTitle}".`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    return tx;
  }

  /**
   * ADMIN: Confirm that the seller payout was actually sent outside the platform.
   * A real bank/Telebirr transfer reference is mandatory; this method does not initiate a transfer.
   */
  public confirmSellerPayout(admin: User, transactionIdOrOrderId: string, payoutReference: string): Transaction {
    if (!admin || (admin.authRole !== 'admin' && admin.role !== 'ADMIN')) {
      throw new Error('Unauthorized: administrator access is required.');
    }
    const reference = String(payoutReference || '').trim();
    if (reference.length < 4 || reference.length > 120) {
      throw new Error('Enter the actual bank or Telebirr transfer reference.');
    }
    this.init();
    const tx = this.transactions.find((item) => item.id === transactionIdOrOrderId || item.transactionNumber === transactionIdOrOrderId || item.orderId === transactionIdOrOrderId);
    if (!tx) throw new Error('Transaction not found.');
    if (tx.status !== 'COMPLETED') throw new Error('The order must be completed before its seller payout can be confirmed.');
    if (tx.payoutStatus === 'PAID') throw new Error('This seller payout has already been confirmed.');
    if (tx.payoutStatus === 'FAILED') throw new Error('This seller payout is marked as failed. Review it before retrying.');
    const timestamp = new Date().toISOString();
    tx.payoutStatus = 'PAID';
    tx.payoutDetails = {
      accountBank: tx.payoutDetails?.accountBank || 'Seller configured payout method',
      accountNumber: tx.payoutDetails?.accountNumber || tx.sellerPhone || 'On File',
      accountHolder: tx.payoutDetails?.accountHolder || tx.sellerName,
      payoutAmountETB: tx.sellerPayoutETB,
      processedAt: timestamp,
      processedByAdmin: admin.fullName || admin.username || admin.email,
      payoutReference: reference
    };
    tx.updatedAt = timestamp;
    this.persist();
    auditService.log({
      actorId: admin.id,
      actorName: admin.fullName || admin.email,
      actorRole: 'ADMIN',
      action: 'PAYOUT_PROCESSED',
      entityType: 'PAYOUT',
      entityId: tx.id,
      details: 'Administrator confirmed seller payout of ' + tx.sellerPayoutETB.toLocaleString() + ' ETB for order #' + tx.orderNumber + ' using transfer reference ' + reference + '.',
      metadata: { transactionNumber: tx.transactionNumber, orderId: tx.orderId, sellerPayoutETB: tx.sellerPayoutETB, platformFeeETB: tx.platformFeeETB, payoutReference: reference }
    });
    notificationService.dispatch({
      targetUserId: tx.sellerId,
      type: 'PAYOUT_PROCESSED',
      title: 'Seller Payout Confirmed',
      message: 'The administrator recorded the completed payout of ' + tx.sellerPayoutETB.toLocaleString() + ' ETB for order #' + tx.orderNumber + '. Reference: ' + reference + '.',
      referenceId: tx.id,
      referenceType: 'transaction'
    });
    return tx;
  }
  /**
   * ADMIN: Issue Refund for Transaction
   * Preserves full history and audit record
   */
  public issueRefund(
    admin: User,
    transactionIdOrOrderId: string,
    reason: string,
    refundDestination?: string
  ): Transaction {
    const authCheck = authService.checkAdminAccess(admin);
    if (!authCheck.granted) {
      throw new Error(`Unauthorized: Admin privileges required (${authCheck.reason || 'FORBIDDEN'}).`);
    }

    if (!reason || !reason.trim()) {
      throw new Error('A detailed refund reason is required.');
    }

    this.init();
    const tx = this.transactions.find(
      (t) => t.id === transactionIdOrOrderId || t.transactionNumber === transactionIdOrOrderId || t.orderId === transactionIdOrOrderId
    );

    if (!tx) {
      throw new Error(`Transaction not found.`);
    }

    if (tx.status === 'REFUNDED') {
      return tx; // Already refunded
    }

    if (tx.status === 'COMPLETED') {
      throw new Error('Cannot issue refund for an already completed transaction where payout was released.');
    }

    const timestamp = new Date().toISOString();
    const refundRecord: TransactionRefundRecord = {
      refundAmountETB: tx.amountETB,
      reason: reason.trim(),
      authorizedBy: admin.fullName || admin.username || '@mr_ebek',
      refundedAt: timestamp,
      refundDestination: refundDestination || tx.buyerPhone || tx.buyerEmail || 'Original Payment Source'
    };

    tx.status = 'REFUNDED';
    tx.escrowStatus = 'REFUNDED';
    tx.payoutStatus = 'FAILED';
    tx.refundDetails = refundRecord;
    tx.updatedAt = timestamp;

    this.persist();

    // Audit log
    auditService.log({
      actorId: admin.id,
      actorName: admin.fullName || admin.email,
      actorRole: 'ADMIN',
      action: 'REFUND_ISSUED',
      entityType: 'REFUND',
      entityId: tx.id,
      details: `Admin ${refundRecord.authorizedBy} issued an order payment refund of ${tx.amountETB.toLocaleString()} ETB for #${tx.transactionNumber}. Reason: ${reason}`,
      metadata: { transactionNumber: tx.transactionNumber, orderId: tx.orderId, refundAmountETB: tx.amountETB, reason }
    });

    // Notify Buyer
    notificationService.dispatch({
      targetUserId: tx.buyerId,
      type: 'REFUND_ISSUED',
      title: 'Order Payment Refund Processed',
      message: `A full refund of ${tx.amountETB.toLocaleString()} ETB for order #${tx.orderNumber} has been issued. Reason: "${reason}".`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    // Notify Seller
    notificationService.dispatch({
      targetUserId: tx.sellerId,
      type: 'REFUND_ISSUED',
      title: 'Order Payment Refunded to Buyer',
      message: `Transaction #${tx.transactionNumber} for "${tx.listingTitle}" was refunded by admin. Reason: "${reason}".`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    return tx;
  }

  /**
   * Cancel Transaction (Buyer or Admin)
   */
  public cancelTransaction(
    actor: User,
    transactionIdOrOrderId: string,
    reason?: string
  ): Transaction {
    if (!actor || !actor.id) {
      throw new Error('Authentication required.');
    }
    this.init();

    const tx = this.transactions.find(
      (t) => t.id === transactionIdOrOrderId || t.transactionNumber === transactionIdOrOrderId || t.orderId === transactionIdOrOrderId
    );

    if (!tx) {
      throw new Error(`Transaction not found.`);
    }

    const isAdmin = actor.authRole === 'admin' || actor.role === 'ADMIN';
    const isBuyer = actor.id === tx.buyerId;

    if (!isAdmin && !isBuyer) {
      throw new Error('Unauthorized: You cannot cancel a transaction belonging to another user.');
    }

    if (tx.status === 'COMPLETED') {
      throw new Error('Completed transactions cannot be cancelled. Please request an admin refund or raise a dispute.');
    }

    if (tx.status === 'PAYMENT_VERIFIED' && !isAdmin) {
      throw new Error('Payment has already been verified for this order. Please request an official admin refund or dispute resolution.');
    }

    if (tx.status === 'CANCELLED') {
      return tx; // Already cancelled
    }

    const timestamp = new Date().toISOString();
    tx.status = 'CANCELLED';
    tx.escrowStatus = tx.verificationStatus === 'VERIFIED' ? 'REFUNDED' : 'PENDING';
    tx.cancellationReason = reason || (isBuyer ? 'Cancelled by buyer' : 'Cancelled by administrator');
    tx.updatedAt = timestamp;

    this.persist();

    // Audit log
    auditService.log({
      actorId: actor.id,
      actorName: actor.fullName || actor.email,
      actorRole: isAdmin ? 'ADMIN' : 'BUYER',
      action: 'TRANSACTION_CANCELLED',
      entityType: 'TRANSACTION',
      entityId: tx.id,
      details: `${isAdmin ? 'Admin' : 'Buyer'} cancelled transaction #${tx.transactionNumber}. Reason: ${tx.cancellationReason}`,
      metadata: { transactionNumber: tx.transactionNumber, orderId: tx.orderId }
    });

    // Notify Buyer
    notificationService.dispatch({
      targetUserId: tx.buyerId,
      type: 'TRANSACTION_CANCELLED',
      title: `Transaction #${tx.transactionNumber} Cancelled`,
      message: `The transaction for "${tx.listingTitle}" has been cancelled.`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    // Notify Seller
    notificationService.dispatch({
      targetUserId: tx.sellerId,
      type: 'TRANSACTION_CANCELLED',
      title: `Order & Transaction Cancelled`,
      message: `The pending transaction for "${tx.listingTitle}" has been cancelled.`,
      referenceId: tx.id,
      referenceType: 'transaction'
    });

    return tx;
  }

  /**
   * ADMIN: Execute Arbitration Settlement
   * Authoritative transaction settlement based on dispute arbitration decision.
   */
  public lockEscrowForDispute(orderId: string): void {
    this.init();
    const tx = this.transactions.find((t) => t.orderId === orderId);
    if (tx && tx.escrowStatus !== 'REFUNDED' && tx.escrowStatus !== 'RELEASED') {
      tx.escrowStatus = 'DISPUTED';
      tx.updatedAt = new Date().toISOString();
      this.persist();
    }
  }

  public executeArbitrationSettlement(
    admin: User,
    orderId: string,
    decision: {
      outcome: 'FULL_REFUND_BUYER' | 'RELEASE_ESCROW_SELLER' | 'SPLIT_SETTLEMENT';
      buyerRefundAmountETB: number;
      sellerPayoutAmountETB: number;
      resolutionNotes: string;
    }
  ): Transaction | null {
    const authCheck = authService.checkAdminAccess(admin);
    if (!authCheck.granted) {
      throw new Error(authCheck.reason || 'Unauthorized: Admin privileges required.');
    }
    
    this.init();
    const tx = this.transactions.find((t) => t.orderId === orderId);
    if (!tx) return null;

    if (tx.status === 'COMPLETED' || tx.status === 'REFUNDED') {
       // Cannot arbitrate already settled transaction
       return tx;
    }

    const timestamp = new Date().toISOString();
    
    if (decision.outcome === 'FULL_REFUND_BUYER') {
      tx.status = 'REFUNDED';
      tx.escrowStatus = 'REFUNDED';
      tx.refundDetails = {
        refundAmountETB: decision.buyerRefundAmountETB,
        reason: decision.resolutionNotes.trim(),
        authorizedBy: admin.fullName || admin.email,
        refundedAt: timestamp,
        refundDestination: 'Buyer Original Method'
      };
    } else if (decision.outcome === 'RELEASE_ESCROW_SELLER') {
      tx.status = 'COMPLETED';
      tx.escrowStatus = 'RELEASED';
      tx.payoutStatus = 'PAID';
      tx.completedAt = timestamp;
      // Recalculate commission and seller payout from the configured rate
      const platformFee = Math.round((decision.sellerPayoutAmountETB * platformSettingsService.getCommissionRate()) / 100);
      const netPayout = decision.sellerPayoutAmountETB - platformFee;
      
      tx.payoutDetails = {
        accountBank: 'Seller Designated Account',
        accountNumber: tx.sellerPhone || 'On File',
        accountHolder: tx.sellerName,
        payoutAmountETB: netPayout,
        processedAt: timestamp,
        processedByAdmin: admin.fullName || '@mr_ebek',
        payoutReference: `EMNET-ARB-${Math.floor(100000 + Math.random() * 900000)}`
      };
    } else if (decision.outcome === 'SPLIT_SETTLEMENT') {
      tx.status = 'COMPLETED';
      tx.escrowStatus = 'RELEASED';
      
      const platformFee = Math.round((decision.sellerPayoutAmountETB * platformSettingsService.getCommissionRate()) / 100);
      const netPayout = decision.sellerPayoutAmountETB - platformFee;

      tx.payoutDetails = {
        accountBank: 'Seller Designated Account',
        accountNumber: tx.sellerPhone || 'On File',
        accountHolder: tx.sellerName,
        payoutAmountETB: netPayout,
        processedAt: timestamp,
        processedByAdmin: admin.fullName || '@mr_ebek',
        payoutReference: `EMNET-SPLIT-${Math.floor(100000 + Math.random() * 900000)}`
      };
      
      tx.refundDetails = {
        refundAmountETB: decision.buyerRefundAmountETB,
        reason: `Split arbitration: ${decision.resolutionNotes.trim()}`,
        authorizedBy: admin.fullName || admin.email,
        refundedAt: timestamp,
        refundDestination: 'Buyer Original Method'
      };
    }

    tx.updatedAt = timestamp;
    this.persist();
    return tx;
  }

  /**
   * Get Transaction by ID with strict authorization
   */
  public getTransactionById(transactionId: string, requestingUser?: User | null): Transaction | null {
    this.init();
    const tx = this.transactions.find(
      (t) => t.id === transactionId || t.transactionNumber === transactionId || t.orderId === transactionId
    );
    if (!tx) return null;

    if (requestingUser) {
      const isAdmin = requestingUser.authRole === 'admin' || requestingUser.role === 'ADMIN';
      const isParticipant = requestingUser.id === tx.buyerId || requestingUser.id === tx.sellerId;
      if (!isAdmin && !isParticipant) {
        return null;
      }
    }
    return tx;
  }

  /**
   * Get Transaction by Order ID
   */
  public getTransactionByOrderId(orderId: string, requestingUser?: User | null): Transaction | null {
    this.init();
    const tx = this.transactions.find((t) => t.orderId === orderId);
    if (!tx) return null;

    if (requestingUser) {
      const isAdmin = requestingUser.authRole === 'admin' || requestingUser.role === 'ADMIN';
      const isParticipant = requestingUser.id === tx.buyerId || requestingUser.id === tx.sellerId;
      if (!isAdmin && !isParticipant) {
        return null;
      }
    }
    return tx;
  }

  /**
   * Get all transactions for a specific user (buyer or seller)
   */
  public getTransactionsForUser(userId: string): Transaction[] {
    this.init();
    return this.transactions
      .filter((t) => t.buyerId === userId || t.sellerId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Get Buyer Transactions
   */
  public getTransactionsByBuyer(buyerId: string, requestingUser?: User | null): Transaction[] {
    this.init();
    if (requestingUser) {
      const isAdmin = requestingUser.authRole === 'admin' || requestingUser.role === 'ADMIN';
      if (!isAdmin && requestingUser.id !== buyerId) {
        return [];
      }
    }
    return this.transactions
      .filter((t) => t.buyerId === buyerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Get Seller Transactions
   */
  public getTransactionsBySeller(sellerId: string, requestingUser?: User | null): Transaction[] {
    this.init();
    if (requestingUser) {
      const isAdmin = requestingUser.authRole === 'admin' || requestingUser.role === 'ADMIN';
      if (!isAdmin && requestingUser.id !== sellerId) {
        return [];
      }
    }
    return this.transactions
      .filter((t) => t.sellerId === sellerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * ADMIN: Get all platform transactions
   */
  public getAllTransactionsForAdmin(requestingUser: User | null): Transaction[] {
    const authCheck = authService.checkAdminAccess(requestingUser);
    if (!authCheck.granted) {
      throw new Error(authCheck.reason || 'Unauthorized: Admin privileges required.');
    }
    this.init();
    return [...this.transactions].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}

export const transactionService = new TransactionService();
