import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { defaultStorageAdapter } from '../services/persistence/index.js';
import { authService } from '../services/auth/authService.js';
import { User, UserRole } from '../types/index.js';
import { pool } from '../db/pg.js';
import { getProfileAvatarUrl } from '../services/profile/profileImageService.js';

export const getJwtSecret = () => {
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.JWT_SECRET) {
      throw new Error('FATAL: JWT_SECRET environment variable is missing in production.');
    }
    return process.env.JWT_SECRET;
  }
  return process.env.JWT_SECRET || 'fallback-secret-for-development';
};

export interface AuthRequest extends Request {
  user?: User;
  authSessionId?: string;
  authSessionExpiresAt?: string;
}

function readSessionCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== 'eom_session') continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim()) || null;
    } catch {
      return null;
    }
  }
  return null;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';
  const cookieToken = readSessionCookie(req);
  const token = bearerToken || cookieToken || '';
  const usesCookie = !bearerToken && Boolean(cookieToken);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
  }

  // SameSite=Lax blocks normal cross-site POSTs; reject an explicitly foreign Origin
  // as an additional CSRF guard for cookie-authenticated state changes.
  if (usesCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    const origin = req.get('origin');
    if (origin) {
      const expectedOrigin = `${req.protocol}://${req.get('host')}`;
      if (origin !== expectedOrigin) {
        return res.status(403).json({ error: 'Forbidden: Cross-origin request blocked.' });
      }
    }
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as {
      id: string; email?: string; role?: string; authRole?: string; jti?: string; exp?: number;
    };
    const decodedId = String(decoded.id || '');
    const decodedEmail = String(decoded.email || '').toLowerCase();
    let user: User | undefined;

    // Every production JWT must map to a live database session. This enables
    // single-session logout and revocation after password resets.
    if (pool) {
      if (!decoded.jti) {
        return res.status(401).json({ error: 'Unauthorized: Session is no longer valid. Please sign in again.' });
      }
      const sessionResult = await pool.query(
        'SELECT id, expires_at FROM auth_sessions WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1',
        [decoded.jti, decodedId]
      );
      if (sessionResult.rows.length !== 1) {
        return res.status(401).json({ error: 'Unauthorized: Session is no longer valid. Please sign in again.' });
      }
      req.authSessionExpiresAt = new Date(sessionResult.rows[0].expires_at).toISOString();
    }
    req.authSessionId = decoded.jti;
    if (!pool && decoded.exp) {
      req.authSessionExpiresAt = new Date(decoded.exp * 1000).toISOString();
    }

    // In production, PostgreSQL is the only customer identity source.
    // Prefer the immutable user ID from the signed JWT; use email only for legacy tokens
    // that do not contain an ID. Never let a mismatched ID/email pair select another user.
    if (pool) {
      const result = decodedId
        ? await pool.query(
            'SELECT id, email, normalized_phone, full_name, username, role, auth_role, is_verified, email_verified, phone_verified, is_active, avatar_url, wallet_balance_etb, locked_balance_etb, created_at, updated_at FROM users WHERE id = $1 LIMIT 1',
            [decodedId]
          )
        : decodedEmail
          ? await pool.query(
              'SELECT id, email, normalized_phone, full_name, username, role, auth_role, is_verified, email_verified, phone_verified, is_active, avatar_url, wallet_balance_etb, locked_balance_etb, created_at, updated_at FROM users WHERE LOWER(email) = $1 LIMIT 1',
              [decodedEmail]
            )
          : { rows: [] };

      if (result.rows.length > 0) {
        const row = result.rows[0];
        user = {
          id: row.id,
          email: row.email,
          phone: row.normalized_phone,
          fullName: row.full_name,
          username: row.username,
          role: row.role as UserRole,
          authRole: row.auth_role,
          isVerified: Boolean(row.is_verified),
          emailVerified: Boolean(row.email_verified),
          phoneVerified: Boolean(row.phone_verified),
          isActive: Boolean(row.is_active),
          avatarUrl: row.avatar_url || '/logo.jpg',
          walletBalanceETB: Number(row.wallet_balance_etb || 0),
          lockedBalanceETB: Number(row.locked_balance_etb || 0),
          createdAt: new Date(row.created_at).toISOString(),
          updatedAt: new Date(row.updated_at).toISOString()
        };
      }
    } else {
      // Non-production development fallback only. Production always requires PostgreSQL.
      const users = defaultStorageAdapter.getAll<User>('users');
      user = users.find((u) => u.id === decodedId || u.email.toLowerCase() === decodedEmail);

      if (!user) {
        try {
          const adminProbe = {
            id: 'usr-admin-01',
            email: 'ak_market@eom.et',
            role: 'ADMIN',
            authRole: 'admin',
            isVerified: true,
            isActive: true,
            createdAt: '',
            updatedAt: ''
          } as User;
          const allAuthUsers = authService.getAllUsersForAdmin(adminProbe);
          user = allAuthUsers.find((u) => u.id === decodedId || u.email.toLowerCase() === decodedEmail);
        } catch {
          // Ignore development fallback lookup failures.
        }
      }
    }

    // Admin login is intentionally backed by a small canonical identity set.
    // This keeps admin access available even when the SQL users table has not been seeded yet.
    if (!user && (decodedId === 'usr-admin-01' || decodedId === 'usr-admin-02')) {
      const isExo = decodedId === 'usr-admin-02';
      user = {
        id: decodedId,
        email: isExo ? 'exo_smm@eom.et' : 'ak_market@eom.et',
        phone: isExo ? '+251911000002' : '+251911000001',
        fullName: 'Administrator (' + (isExo ? '@EXO_SMM' : '@AK_MARKET') + ')',
        username: isExo ? '@EXO_SMM' : '@AK_MARKET',
        role: 'ADMIN',
        authRole: 'admin',
        isVerified: true,
        emailVerified: true,
        phoneVerified: true,
        isActive: true,
        walletBalanceETB: 0,
        lockedBalanceETB: 0,
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: new Date().toISOString()
      };
    }

    if (!user) {
      return res.status(401).json({ error: 'Unauthorized: User account not found' });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Forbidden: Account suspended or deactivated' });
    }

    // Keep the primary administrator's visible login identity consistent after loading
    // the persisted database row (which may still contain the former handle).
    if (user.id === 'usr-admin-01') {
      user.username = '@AK_MARKET';
      user.fullName = 'Administrator (@AK_MARKET)';
    }

    // Load the saved profile photo so account, seller, and admin screens agree.
    user.avatarUrl = getProfileAvatarUrl(user.id, user.avatarUrl);

    req.user = user;
    next();
  } catch (error: any) {
    if (error?.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Unauthorized: Session expired, please sign in again' });
    }
    return res.status(401).json({ error: 'Unauthorized: Invalid authentication token' });
  }
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
  }

  const access = authService.checkAdminAccess(req.user);
  if (!access.granted) {
    return res.status(403).json({ error: 'Forbidden: Admin access required.' });
  }

  next();
};

export const requireRole = (allowedRoles: UserRole | UserRole[]) => {
  const rolesArray = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const isAdmin = req.user.authRole === 'admin' || req.user.role === 'ADMIN';
    const hasRole = rolesArray.includes(req.user.role) || isAdmin;

    if (!hasRole) {
      return res.status(403).json({ error: `Forbidden: Only ${rolesArray.join(' or ')} role can perform this action.` });
    }

    next();
  };
};
