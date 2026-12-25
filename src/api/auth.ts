import { Router } from 'express';
import { createHash, randomBytes, randomUUID, timingSafeEqual as safeBufferEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db/pg.js';
import { authService } from '../services/auth/authService.js';
import { defaultStorageAdapter } from '../services/persistence/index.js';
import { User } from '../types/index.js';
import { requireAuth, AuthRequest, getJwtSecret } from '../middleware/authMiddleware.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validateEthiopianPhone } from '../services/auth/validators.js';
import { clearProfileAvatar, getProfileAvatarUrl, saveProfileAvatarUrl } from '../services/profile/profileImageService.js';

export const authRouter = Router();

function secureSecretEquals(candidate: string, expected: string): boolean {
  const candidateDigest = createHash('sha256').update(candidate, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return safeBufferEqual(candidateDigest, expectedDigest);
}

async function issueSessionToken(
  user: User,
  lifetime: '8h' | '7d'
): Promise<{ token: string; expiresAt: string; maxAgeMs: number }> {
  const sessionId = randomUUID();
  const maxAgeMs = lifetime === '8h' ? 8 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs);

  if (pool) {
    await pool.query(
      'INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)',
      [sessionId, user.id, expiresAt]
    );
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, authRole: user.authRole },
    getJwtSecret(),
    { expiresIn: lifetime, algorithm: 'HS256', jwtid: sessionId }
  );
  return { token, expiresAt: expiresAt.toISOString(), maxAgeMs };
}

function setSessionCookie(res: import('express').Response, token: string, maxAgeMs: number): void {
  const secure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL_ENV);
  const cookie = [
    `eom_session=${encodeURIComponent(token)}`,
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : [])
  ].join('; ');
  res.setHeader('Set-Cookie', cookie);
}

function clearSessionCookie(res: import('express').Response): void {
  const secure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL_ENV);
  res.setHeader(
    'Set-Cookie',
    `eom_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`
  );
}

// In-memory registration lock to prevent concurrent duplicate registration requests
const registrationLock = new Set<string>();

const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  fullName: z.string().min(2, 'Full name is required'),
  phone: z.string().trim().optional().or(z.literal('')),
  // Keep username friendly: normalize it server-side instead of exposing rigid
  // "3-32 characters" validation messages to customers.
  username: z.string().trim().max(100, 'Username is too long.').optional().or(z.literal('')),
  role: z.string().optional()
});

const loginSchema = z.object({
  email: z.string().optional(),
  identifier: z.string().optional(),
  password: z.string().min(1, 'Password is required')
}).refine((data) => data.email || data.identifier, { message: 'Email or username/phone is required' });

authRouter.post('/login', authRateLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const identifier = (parsed.identifier || parsed.email || '').trim();
    const password = parsed.password;

    const cleanIdent = identifier.toLowerCase();
    const bareIdent = cleanIdent.replace(/^@/, '');
    const loginPhoneCheck = validateEthiopianPhone(identifier);
    const normalizedLoginPhone = loginPhoneCheck.isValid ? loginPhoneCheck.normalized : identifier.trim();

    // EOM is the primary admin login handle. Keep the previous handle as a temporary legacy alias.
    const configuredAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const configuredAdminUsername = (process.env.ADMIN_USERNAME || 'EOM').trim().toLowerCase().replace(/^@/, '');
    const isConfiguredAdminEmail = Boolean(configuredAdminEmail) && cleanIdent === configuredAdminEmail;
    const isAdminIdent =
      bareIdent === configuredAdminUsername ||
      bareIdent === 'eom' ||
      bareIdent === 'ak_market' ||
      cleanIdent === 'ak_market@eom.et' ||
      bareIdent === 'exo_smm' ||
      cleanIdent === 'exo_smm@eom.et' ||
      cleanIdent === 'exo_smm@ethioonline.market' ||
      isConfiguredAdminEmail;

    if (isAdminIdent) {
      const configuredAdminPassword = process.env.ADMIN_PASSWORD || '';
      const configuredAdminPasswordHash = process.env.ADMIN_PASSWORD_HASH?.trim() || '';
      const adminPasswordValid = configuredAdminPasswordHash
        ? await bcrypt.compare(password, configuredAdminPasswordHash)
        : Boolean(configuredAdminPassword) && secureSecretEquals(password, configuredAdminPassword);
      if (!adminPasswordValid) {
        return res.status(401).json({ error: 'Invalid email/username or password.' });
      }

      const isExo = !isConfiguredAdminEmail && (bareIdent === 'exo_smm' || cleanIdent.includes('exo_smm'));
      const adminUser: User = isExo ? {
        id: 'usr-admin-02',
        email: 'exo_smm@eom.et',
        phone: '+251911000002',
        fullName: 'Administrator (@EXO_SMM)',
        username: '@EXO_SMM',
        role: 'ADMIN',
        authRole: 'admin',
        isVerified: true,
        emailVerified: true,
        phoneVerified: true,
        isActive: true,
        walletBalanceETB: 0,
        lockedBalanceETB: 0,
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: new Date().toISOString()
      } : {
        id: 'usr-admin-01',
        email: configuredAdminEmail || 'ak_market@eom.et',
        phone: '+251911000001',
        fullName: 'Administrator (@AK_MARKET)',
        username: '@AK_MARKET',
        role: 'ADMIN',
        authRole: 'admin',
        isVerified: true,
        emailVerified: true,
        phoneVerified: true,
        isActive: true,
        walletBalanceETB: 0,
        lockedBalanceETB: 0,
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: new Date().toISOString()
      };

      const session = await issueSessionToken(adminUser, '8h');
      setSessionCookie(res, session.token, session.maxAgeMs);

      adminUser.avatarUrl = getProfileAvatarUrl(adminUser.id, adminUser.avatarUrl);
      return res.json({ success: true, expiresAt: session.expiresAt, user: adminUser });
    }

    let user: User | null = null;
    const atIdent = `@${bareIdent}`;

    if (pool) {
      const result = await pool.query(
        'SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 OR LOWER(username) = $3 OR normalized_phone = $4',
        [cleanIdent, cleanIdent, atIdent, normalizedLoginPhone]
      );
      if (result.rows.length > 0) {
        const row = result.rows[0];
        user = {
          id: row.id,
          email: row.email,
          phone: row.normalized_phone,
          fullName: row.full_name,
          username: row.username,
          role: row.role as any,
          authRole: row.auth_role as any,
          isVerified: row.is_verified,
          emailVerified: row.email_verified,
          phoneVerified: row.phone_verified,
          isActive: row.is_active,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          walletBalanceETB: row.wallet_balance_etb || 0,
          lockedBalanceETB: row.locked_balance_etb || 0
        };
      }
    }

    if (!user && !pool) {
      // Legacy credential vault is available only in local development.
      // Production authentication must resolve to a PostgreSQL users row.
      const allUsers = authService.getAllUsersForAdmin({
        id: 'usr-admin-01',
        email: 'ak_market@eom.et',
        role: 'ADMIN',
        authRole: 'admin',
        isVerified: true,
        isActive: true,
        createdAt: '',
        updatedAt: ''
      } as User);

      user = allUsers.find(
        (u) =>
          u.email.toLowerCase() === cleanIdent ||
          u.username?.toLowerCase() === cleanIdent ||
          u.username?.toLowerCase() === bareIdent ||
          u.username?.toLowerCase() === atIdent ||
          u.phone === identifier
      ) || null;
    }

    if (!user && !pool) {
      const usersFromStorage = defaultStorageAdapter.getAll<User>('users');
      user = usersFromStorage.find(
        (u) =>
          u.email.toLowerCase() === cleanIdent ||
          u.username?.toLowerCase() === cleanIdent ||
          u.username?.toLowerCase() === bareIdent ||
          u.username?.toLowerCase() === atIdent ||
          u.phone === identifier
      ) || null;
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid email/username or password.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Account suspended or deactivated.' });
    }
    user.avatarUrl = getProfileAvatarUrl(user.id, user.avatarUrl);

    let isMatch = false;
    if (pool) {
      const result = await pool.query('SELECT password_hash FROM users_secrets WHERE user_id = $1', [user.id]);
      // Production credentials must exist in the dedicated PostgreSQL secret table.
      // Do not fall back to demo or in-memory credential stores when the row is missing.
      isMatch = result.rows.length === 1
        ? await bcrypt.compare(password, result.rows[0].password_hash)
        : false;
    } else {
      const secrets = defaultStorageAdapter.getAll<any>('users_secrets');
      const secret = secrets.find((s) => s.id === user?.id || s.userId === user?.id);
      if (secret && secret.password_hash) {
        isMatch = await bcrypt.compare(password, secret.password_hash);
      } else {
        try {
          const loginRes = await authService.login({ identifier, password });
          isMatch = Boolean(loginRes && loginRes.user);
        } catch {
          isMatch = false;
        }
      }
    }

    if (isMatch) {
      const session = await issueSessionToken(user, '7d');
      setSessionCookie(res, session.token, session.maxAgeMs);

      // Return user without any sensitive secret fields or access token.
      const { ...safeUser } = user;
      res.json({ success: true, expiresAt: session.expiresAt, user: safeUser });
    } else {
      res.status(401).json({ error: 'Invalid email/username or password.' });
    }
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0].message });
    } else if (err?.code === '23505') {
      res.status(409).json({ error: 'An account with the same email, phone number, or username already exists.' });
    } else {
      res.status(401).json({ error: err.message || 'Authentication failed' });
    }
  }
});

authRouter.post('/register', authRateLimiter, async (req, res) => {
  let lockKey = '';
  try {
    const { email, password, fullName, phone, username } = registerSchema.parse(req.body);

    const cleanEmail = email.trim().toLowerCase();
    const rawUsername = (username || cleanEmail.split('@')[0] || '').replace(/^@/, '').toLowerCase();

    // Check reserved administrative handles
    if (
      rawUsername === 'eom' ||
      rawUsername === 'ak_market' ||
      rawUsername === 'exo_smm' ||
      cleanEmail.includes('ak_market') ||
      cleanEmail.includes('exo_smm')
    ) {
      return res.status(400).json({ error: 'This username or email address is reserved by EOM system administration.' });
    }

    const phoneValue = (phone || '').trim();
    const phoneCheck = phoneValue ? validateEthiopianPhone(phoneValue) : { isValid: true, normalized: '' };
    if (phoneValue && !phoneCheck.isValid) {
      return res.status(400).json({ error: phoneCheck.error || 'Invalid Ethiopian phone number.' });
    }
    const normalizedPhone = phoneCheck.normalized || null;

    lockKey = `${cleanEmail}:${normalizedPhone || 'no-phone'}`;

    // Concurrent registration race condition protection
    if (registrationLock.has(lockKey)) {
      return res.status(409).json({ error: 'Registration request already in progress for this email or phone.' });
    }
    registrationLock.add(lockKey);

    const formattedUsername = `@${rawUsername}`;

    if (pool) {
      const existing = await pool.query(
        'SELECT id, email, normalized_phone, username FROM users WHERE LOWER(email) = $1 OR normalized_phone = $2 OR LOWER(username) = $3',
        [cleanEmail, normalizedPhone, formattedUsername.toLowerCase()]
      );
      if (existing.rows.length > 0) {
        registrationLock.delete(lockKey);
        const duplicate = existing.rows[0];
        if (duplicate.email?.toLowerCase() === cleanEmail) {
          return res.status(409).json({ error: 'Email already registered. Please sign in instead.' });
        }
        if (duplicate.normalized_phone === normalizedPhone) {
          return res.status(409).json({ error: 'Phone number already registered. Please sign in instead.' });
        }
        return res.status(409).json({ error: 'Username already taken. Please choose a different username.' });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const id = `usr-${randomUUID()}`;
      const now = new Date().toISOString();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO users (id, email, normalized_phone, full_name, username, role, auth_role, is_verified, email_verified, phone_verified, is_active, wallet_balance_etb, locked_balance_etb, avatar_url)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, 0, 0, $11)`,
          [id, cleanEmail, normalizedPhone, fullName.trim(), formattedUsername, 'USER', 'user', true, true, true, '/logo.jpg']
        );
        await client.query(
          `INSERT INTO users_secrets (user_id, password_hash) VALUES ($1, $2)`,
          [id, hashedPassword]
        );
        await client.query('COMMIT');
      } catch (dbError: any) {
        await client.query('ROLLBACK');
        throw dbError;
      } finally {
        client.release();
      }
    } else {
      const users = defaultStorageAdapter.getAll<User>('users');
      const exists = users.find(
        (u) => u.email.toLowerCase() === cleanEmail || u.phone === normalizedPhone || u.username?.toLowerCase() === formattedUsername.toLowerCase()
      );
      if (exists) {
        registrationLock.delete(lockKey);
        if (exists.email.toLowerCase() === cleanEmail) return res.status(409).json({ error: 'Email already registered. Please sign in instead.' });
        if (exists.phone === normalizedPhone) return res.status(409).json({ error: 'Phone number already registered. Please sign in instead.' });
        return res.status(409).json({ error: 'Username already taken. Please choose a different username.' });
      }

      const id = `usr-${randomUUID()}`;
      const newUser: User = {
        id,
        email: cleanEmail,
        phone: normalizedPhone,
        fullName: fullName.trim(),
        username: formattedUsername,
        role: 'USER',
        authRole: 'user',
        isVerified: true,
        emailVerified: true,
        phoneVerified: true,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        walletBalanceETB: 0,
        lockedBalanceETB: 0
      };
      const hashedPassword = await bcrypt.hash(password, 10);
      defaultStorageAdapter.save('users', newUser);
      defaultStorageAdapter.save('users_secrets', { id, password_hash: hashedPassword });

      // Also register into authService memory
      try {
        await authService.register({
          fullName,
          email: cleanEmail,
          phone: normalizedPhone || '',
          username: formattedUsername,
          password,
          confirmPassword: password,
          agreedToTerms: true
        });
      } catch {
        // Memory registration sync safety
      }
    }

    registrationLock.delete(lockKey);
    res.json({ success: true });
  } catch (err: any) {
    if (lockKey) registrationLock.delete(lockKey);
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0].message });
    } else if (err?.code === '23505') {
      res.status(409).json({ error: 'An account with the same email, phone number, or username already exists.' });
    } else {
      res.status(500).json({ error: err.message });
    }
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ user: req.user, expiresAt: req.authSessionExpiresAt });
});

authRouter.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  clearSessionCookie(res);
  try {
    if (pool && req.authSessionId && req.user) {
      await pool.query(
        'UPDATE auth_sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL',
        [req.authSessionId, req.user.id]
      );
    } else if (req.user) {
      await authService.logout();
    }
    return res.json({ success: true });
  } catch (error: any) {
    console.error('[EOM] Logout session revocation failed:', error?.message || error);
    return res.status(503).json({ error: 'Could not securely end this session. Please try again.' });
  }
});

authRouter.post('/verify-email', requireAuth, async (_req: AuthRequest, res) => {
  return res.status(503).json({ error: 'Email verification is not enabled on this EOM deployment. Please contact support.' });
});

authRouter.post('/resend-verification', requireAuth, async (_req: AuthRequest, res) => {
  return res.status(503).json({ error: 'Email verification is not enabled on this EOM deployment. Please contact support.' });
});

authRouter.post('/request-password-reset', authRateLimiter, async (req, res) => {
  const parsed = z.object({ email: z.string().email().max(255) }).safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter a valid registered email address.' });
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const appUrl = process.env.APP_URL?.trim();
  if (!pool || !apiKey || !from || !appUrl) {
    return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please contact EOM support.' });
  }

  try {
    const baseUrl = new URL(appUrl);
    if (process.env.NODE_ENV === 'production' && baseUrl.protocol !== 'https:') {
      return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please contact EOM support.' });
    }

    const lookup = await pool.query(
      'SELECT id, email FROM users WHERE LOWER(email) = $1 AND is_active = TRUE LIMIT 1',
      [parsed.data.email.trim().toLowerCase()]
    );

    // Keep the response identical for known and unknown email addresses.
    if (lookup.rows.length === 0) {
      return res.json({ success: true, message: 'If an active EOM account uses that email, a reset link will be sent.' });
    }

    const target = lookup.rows[0];
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await pool.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [target.id]
    );
    await pool.query(
      'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
      [randomUUID(), target.id, tokenHash, expiresAt]
    );

    baseUrl.searchParams.delete('resetToken');
    baseUrl.hash = new URLSearchParams({ resetToken: rawToken }).toString();
    const resetLink = baseUrl.toString();
    const mailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: [target.email],
        subject: 'Reset your Ethio Online Market password',
        text: `We received a request to reset your EOM password. Open this link within 30 minutes: ${resetLink}\n\nIf you did not request this, you can ignore this email.`
      })
    });

    if (!mailResponse.ok) {
      await pool.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL',
        [tokenHash]
      );
      console.error('[EOM] Password reset email provider rejected a send. HTTP status:', mailResponse.status);
      return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please contact EOM support.' });
    }

    return res.json({ success: true, message: 'If an active EOM account uses that email, a reset link will be sent.' });
  } catch (error: any) {
    console.error('[EOM] Password reset request failed:', error?.message || error);
    return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please contact EOM support.' });
  }
});

authRouter.post('/confirm-password-reset', authRateLimiter, async (req, res) => {
  const parsed = z.object({
    token: z.string().min(32).max(256),
    newPassword: z.string().min(8).max(72),
    confirmPassword: z.string().min(8).max(72)
  }).safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'The reset link or new password is invalid.' });
  }
  if (parsed.data.newPassword !== parsed.data.confirmPassword) {
    return res.status(400).json({ error: 'The new passwords do not match.' });
  }
  if (!pool) {
    return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please contact EOM support.' });
  }

  const tokenHash = createHash('sha256').update(parsed.data.token, 'utf8').digest('hex');
  let client: import('pg').PoolClient | undefined;
  try {
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    client = await pool.connect();
    await client.query('BEGIN');
    const tokenResult = await client.query(
      'SELECT id, user_id FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() FOR UPDATE',
      [tokenHash]
    );
    if (tokenResult.rows.length !== 1) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'The reset link is invalid or has expired.' });
    }

    const userId = tokenResult.rows[0].user_id;
    const updateResult = await client.query(
      'UPDATE users_secrets SET password_hash = $2, updated_at = NOW() WHERE user_id = $1',
      [userId, passwordHash]
    );
    if (updateResult.rowCount !== 1) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'The reset link is invalid or has expired.' });
    }

    await client.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1',
      [tokenResult.rows[0].id]
    );
    // A password reset invalidates every existing browser session for the account.
    await client.query(
      'UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    );
    await client.query('COMMIT');
    return res.json({ success: true });
  } catch (error: any) {
    await client?.query('ROLLBACK').catch(() => undefined);
    console.error('[EOM] Password reset confirmation failed:', error?.message || error);
    return res.status(503).json({ error: 'Password reset is temporarily unavailable. Please contact EOM support.' });
  } finally {
    client?.release();
  }
});

authRouter.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user as User;
    const { fullName, phone, username, avatarUrl } = req.body || {};

    if (avatarUrl !== undefined) {
      if (avatarUrl === '/logo.jpg' || avatarUrl === '') {
        clearProfileAvatar(user.id);
      } else if (typeof avatarUrl === 'string') {
        saveProfileAvatarUrl(user.id, avatarUrl);
      } else {
        return res.status(400).json({ error: 'Please upload a valid profile image.' });
      }
    }
    const resolvedAvatarUrl = getProfileAvatarUrl(user.id, user.avatarUrl);

    if (pool) {
      const phoneUpdate = phone !== undefined ? validateEthiopianPhone(String(phone)) : null;
      if (phoneUpdate && !phoneUpdate.isValid) {
        return res.status(400).json({ error: phoneUpdate.error || 'Invalid Ethiopian phone number.' });
      }
      const normalizedPhone = phoneUpdate?.normalized ?? undefined;
      const normalizedUsername = username !== undefined ? `@${String(username).trim().replace(/^@/, '').toLowerCase()}` : undefined;
      if (normalizedUsername === '@' || normalizedUsername === '@eom' || normalizedUsername === '@ak_market' || normalizedUsername === '@exo_smm') {
        return res.status(400).json({ error: 'This username is reserved by EOM system administration or is invalid.' });
      }

      if (normalizedPhone) {
        const phoneConflict = await pool.query('SELECT id FROM users WHERE id <> $1 AND normalized_phone = $2 LIMIT 1', [user.id, normalizedPhone]);
        if (phoneConflict.rows.length) return res.status(409).json({ error: 'Another account is already using this phone number.' });
      }
      if (normalizedUsername) {
        const usernameConflict = await pool.query('SELECT id FROM users WHERE id <> $1 AND LOWER(username) = $2 LIMIT 1', [user.id, normalizedUsername.toLowerCase()]);
        if (usernameConflict.rows.length) return res.status(409).json({ error: 'Another account is already using this username.' });
      }

      const updated = await pool.query(
        `UPDATE users SET full_name = COALESCE($2, full_name), normalized_phone = COALESCE($3, normalized_phone), username = COALESCE($4, username), updated_at = NOW() WHERE id = $1 RETURNING id, email, normalized_phone, full_name, username, role, auth_role, is_verified, email_verified, phone_verified, is_active, avatar_url, wallet_balance_etb, locked_balance_etb, created_at, updated_at`,
        [user.id, fullName?.trim() || null, normalizedPhone ?? null, normalizedUsername ?? null]
      );
      if (!updated.rows.length) return res.status(404).json({ error: 'User account not found.' });
      const row = updated.rows[0];
      return res.json({
        id: row.id, email: row.email, phone: row.normalized_phone, fullName: row.full_name, username: row.username,
        role: row.role, authRole: row.auth_role, isVerified: Boolean(row.is_verified), emailVerified: Boolean(row.email_verified),
        phoneVerified: Boolean(row.phone_verified), isActive: Boolean(row.is_active), avatarUrl: resolvedAvatarUrl,
        walletBalanceETB: Number(row.wallet_balance_etb || 0), lockedBalanceETB: Number(row.locked_balance_etb || 0),
        createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString()
      });
    }

    const updated = await authService.updateProfile(user.id, { fullName, phone, username });
    res.json({ ...updated, avatarUrl: resolvedAvatarUrl });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
