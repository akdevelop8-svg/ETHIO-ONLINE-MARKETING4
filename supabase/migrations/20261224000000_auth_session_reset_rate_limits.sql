-- EOM auth/session hardening.
-- Apply this migration in the Supabase SQL Editor before promoting the matching application code.

BEGIN;

CREATE TABLE IF NOT EXISTS public.auth_sessions (
    id UUID PRIMARY KEY,
    user_id VARCHAR(100) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active
  ON public.auth_sessions(user_id, expires_at) WHERE revoked_at IS NULL;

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

REVOKE ALL PRIVILEGES ON TABLE
  public.users, public.users_secrets, public.listings, public.orders,
  public.transactions, public.disputes, public.audit_logs, public.notifications,
  public.backend_storage, public.community_messages, public.auth_sessions,
  public.password_reset_tokens, public.api_rate_limits
FROM anon, authenticated;

COMMIT;
