import { Request, Response, NextFunction } from 'express';
import { generateSecureToken } from '../services/auth/crypto.js';

export interface SecurityRequest extends Request {
  id?: string;
}

/**
 * Express Security Headers Middleware
 * Protects against XSS, clickjacking, MIME-sniffing, and protocol downgrade.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  // Prevent MIME-type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Block framing; this application does not need to be embedded in third-party pages.
  res.setHeader('X-Frame-Options', 'DENY');


  // Enforce HTTPS in production
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }

  // Download options for IE8+
  res.setHeader('X-Download-Options', 'noopen');

  // Referrer and browser capability policies.
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');

  // Basic CSP
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';"
  );

  next();
}

/**
 * Request Correlation ID Middleware
 * Attaches unique X-Request-ID to incoming requests and response headers.
 */
export function correlationIdMiddleware(req: SecurityRequest, res: Response, next: NextFunction) {
  // Always generate a server-controlled ID; never reflect untrusted header text into logs.
  const requestId = generateSecureToken('req');

  req.id = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
}

/**
 * Centralized Production-Safe Error Handler Middleware
 * Sanitizes errors so stack traces and internal secrets are never leaked.
 */
export function errorHandlerMiddleware(err: any, req: SecurityRequest, res: Response, next: NextFunction) {
  const requestId = req.id || 'unknown';
  const isProd = process.env.NODE_ENV === 'production';

  // Log error internally with correlation ID
  console.error(`[SERVER ERROR] [ReqID: ${requestId}]`, err?.stack || err?.message || err);

  const candidateStatus = Number(err.status || err.statusCode || 500);
  const statusCode = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599 ? candidateStatus : 500;
  const safeMessage = isProd
    ? 'An unexpected error occurred. Please contact EOM support if the problem persists.'
    : err.message || 'Internal Server Error';

  res.status(statusCode).json({
    error: safeMessage,
    requestId,
    ...(isProd ? {} : { details: err.message, stack: err.stack })
  });
}
