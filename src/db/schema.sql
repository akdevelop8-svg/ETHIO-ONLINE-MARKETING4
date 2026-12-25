-- ========================================================
-- EOM (Ethio Online Market) Production PostgreSQL Schema
-- Phase 10: Production Backend & Persistent Data Foundation
-- ========================================================

-- Enable UUID extension if supported
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(100) PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    normalized_phone VARCHAR(50) UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('BUYER', 'SELLER', 'ADMIN', 'MODERATOR', 'USER')),
    auth_role VARCHAR(50) NOT NULL CHECK (auth_role IN ('guest', 'user', 'admin')),
    is_verified BOOLEAN DEFAULT FALSE,
    email_verified BOOLEAN DEFAULT FALSE,
    phone_verified BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    avatar_url VARCHAR(500),
    wallet_balance_etb INT DEFAULT 0 CHECK (wallet_balance_etb >= 0),
    locked_balance_etb INT DEFAULT 0 CHECK (locked_balance_etb >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. LISTINGS TABLE
CREATE TABLE IF NOT EXISTS listings (
    id VARCHAR(100) PRIMARY KEY,
    seller_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_name VARCHAR(150) NOT NULL,
    platform VARCHAR(50) NOT NULL CHECK (platform IN ('youtube', 'instagram', 'tiktok', 'telegram', 'facebook')),
    title VARCHAR(255) NOT NULL,
    handle VARCHAR(150) NOT NULL,
    channel_url VARCHAR(500) NOT NULL,
    category VARCHAR(100) NOT NULL,
    description TEXT,
    followers_count INT DEFAULT 0,
    subscribers_count INT,
    average_views INT,
    average_likes INT,
    account_age_months INT,
    is_monetized BOOLEAN DEFAULT FALSE,
    price_etb INT NOT NULL CHECK (price_etb > 0),
    price_rating VARCHAR(50),
    status VARCHAR(50) NOT NULL,
    moderation_status VARCHAR(50),
    analytics_screenshot_url TEXT,
    profile_image_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Keep the database enum aligned with the five supported marketplace platforms.
ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_platform_check;
ALTER TABLE public.listings ADD CONSTRAINT listings_platform_check
  CHECK (platform IN ('youtube', 'instagram', 'tiktok', 'telegram', 'facebook'));

-- 3. ORDERS TABLE
CREATE TABLE IF NOT EXISTS orders (
    id VARCHAR(100) PRIMARY KEY,
    order_number VARCHAR(100) UNIQUE NOT NULL,
    listing_id VARCHAR(100) NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
    buyer_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_etb INT NOT NULL CHECK (amount_etb > 0),
    platform_fee_etb INT NOT NULL CHECK (platform_fee_etb >= 0),
    seller_payout_etb INT NOT NULL CHECK (seller_payout_etb >= 0),
    status VARCHAR(50) NOT NULL,
    escrow_status VARCHAR(50) NOT NULL,
    payment_method VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. TRANSACTIONS TABLE
CREATE TABLE IF NOT EXISTS transactions (
    id VARCHAR(100) PRIMARY KEY,
    transaction_number VARCHAR(100) UNIQUE NOT NULL,
    order_id VARCHAR(100) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    buyer_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_etb INT NOT NULL CHECK (amount_etb > 0),
    platform_fee_etb INT NOT NULL CHECK (platform_fee_etb >= 0),
    seller_payout_etb INT NOT NULL CHECK (seller_payout_etb >= 0),
    payment_method VARCHAR(50) NOT NULL,
    payment_destination_account VARCHAR(255),
    status VARCHAR(50) NOT NULL,
    verification_status VARCHAR(50) NOT NULL,
    escrow_status VARCHAR(50) NOT NULL,
    payout_status VARCHAR(50) NOT NULL,
    payment_reference VARCHAR(100),
    payment_proof_url VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. DISPUTES TABLE
CREATE TABLE IF NOT EXISTS disputes (
    id VARCHAR(100) PRIMARY KEY,
    dispute_number VARCHAR(100) UNIQUE NOT NULL,
    order_id VARCHAR(100) NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    buyer_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason VARCHAR(100) NOT NULL,
    details TEXT NOT NULL,
    status VARCHAR(50) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. AUDIT LOGS TABLE
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(100) PRIMARY KEY,
    action VARCHAR(255) NOT NULL,
    actor_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    actor_name VARCHAR(150) NOT NULL,
    actor_role VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id VARCHAR(100),
    details TEXT NOT NULL,
    status VARCHAR(50) NOT NULL CHECK (status IN ('SUCCESS', 'WARNING', 'FAILED')),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. NOTIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(100) PRIMARY KEY,
    user_id VARCHAR(100) NOT NULL, -- user ID or 'ADMIN'
    type VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    reference_id VARCHAR(100),
    reference_type VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. USER SECRETS TABLE
-- Password hashes are intentionally isolated from the public user profile table.
CREATE TABLE IF NOT EXISTS users_secrets (
    user_id VARCHAR(100) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 9. GENERIC PERSISTENCE STORE
-- Stores application-domain objects in JSONB so the synchronous service/repository
-- layer persists across Vercel serverless invocations while keeping secrets out of this store.
CREATE TABLE IF NOT EXISTS backend_storage (
    collection VARCHAR(150) NOT NULL,
    id VARCHAR(150) NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (collection, id)
);

CREATE INDEX IF NOT EXISTS idx_backend_storage_collection ON backend_storage(collection);

-- Create highly-efficient indexes for rapid lookups and joins
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_id);
CREATE INDEX IF NOT EXISTS idx_transactions_order ON transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_disputes_order ON disputes(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);


-- 10. COMMUNITY MESSAGES
-- Persist community chat separately because it is queried directly by SQL.
CREATE TABLE IF NOT EXISTS community_messages (
    id UUID PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_community_messages_created_at ON community_messages(created_at);

-- Additional indexes for common joins and owner-scoped queries.
CREATE INDEX IF NOT EXISTS idx_orders_listing ON orders(listing_id);
CREATE INDEX IF NOT EXISTS idx_transactions_buyer ON transactions(buyer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_seller ON transactions(seller_id);
CREATE INDEX IF NOT EXISTS idx_disputes_buyer ON disputes(buyer_id);
CREATE INDEX IF NOT EXISTS idx_disputes_seller ON disputes(seller_id);

-- Private application data is only accessed by the trusted server-side role.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backend_storage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_messages ENABLE ROW LEVEL SECURITY;

DO $eom_app_policies$
DECLARE table_name text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eom_app') THEN
    FOREACH table_name IN ARRAY ARRAY[
      'users', 'users_secrets', 'listings', 'orders', 'transactions',
      'disputes', 'audit_logs', 'notifications', 'backend_storage',
      'community_messages'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = table_name
          AND policyname = 'eom_app_service_access'
      ) THEN
        EXECUTE format(
          'CREATE POLICY eom_app_service_access ON public.%I FOR ALL TO eom_app USING (true) WITH CHECK (true)',
          table_name
        );
      END IF;
    END LOOP;
  END IF;
END
$eom_app_policies$;



-- 11. Server-side auth sessions. Synthetic admin IDs are permitted, so user_id has no FK.
CREATE TABLE IF NOT EXISTS public.auth_sessions (
    id UUID PRIMARY KEY,
    user_id VARCHAR(100) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active
  ON public.auth_sessions(user_id, expires_at) WHERE revoked_at IS NULL;

-- 12. One-time password reset tokens. Only SHA-256 hashes are stored.
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id UUID PRIMARY KEY,
    user_id VARCHAR(100) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_active
  ON public.password_reset_tokens(user_id, expires_at) WHERE used_at IS NULL;

-- 13. Shared serverless fixed-window rate limits. Client IPs are hashed in application code.
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
    bucket_key CHAR(64) PRIMARY KEY,
    window_started_at TIMESTAMPTZ NOT NULL,
    hits INTEGER NOT NULL CHECK (hits > 0),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expiry ON public.api_rate_limits(expires_at);

ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

DO $eom_security_policies$
DECLARE table_name TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eom_app') THEN
    FOREACH table_name IN ARRAY ARRAY['auth_sessions', 'password_reset_tokens', 'api_rate_limits']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = table_name
          AND policyname = 'eom_app_service_access'
      ) THEN
        EXECUTE format(
          'CREATE POLICY eom_app_service_access ON public.%I FOR ALL TO eom_app USING (true) WITH CHECK (true)',
          table_name
        );
      END IF;
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO eom_app', table_name);
    END LOOP;
  END IF;
END
$eom_security_policies$;

-- These private tables are accessed through the trusted server-side database connection only.
-- Remove broad direct Data API permissions; RLS remains enabled as defense in depth.
REVOKE ALL PRIVILEGES ON TABLE
  public.users, public.users_secrets, public.listings, public.orders,
  public.transactions, public.disputes, public.audit_logs, public.notifications,
  public.backend_storage, public.community_messages, public.auth_sessions,
  public.password_reset_tokens, public.api_rate_limits
FROM anon, authenticated;
