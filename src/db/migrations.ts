import fs from 'node:fs';
import path from 'node:path';
import { pool } from './pg.js';

export async function runMigrations(): Promise<void> {
  const mustApplySchema = process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.NODE_ENV === 'production';

  if (!pool) {
    if (mustApplySchema) {
      throw new Error('DATABASE_URL is required before the EOM schema can be applied.');
    }
    console.warn('No database pool available; skipping SQL schema setup in local development.');
    return;
  }

  if (process.env.DATABASE_SCHEMA_PREAPPLIED === 'true') {
    const check = await pool.query(`
      SELECT
        to_regclass('public.users') IS NOT NULL AS users_ready,
        to_regclass('public.users_secrets') IS NOT NULL AS secrets_ready,
        to_regclass('public.listings') IS NOT NULL AS listings_ready,
        to_regclass('public.orders') IS NOT NULL AS orders_ready,
        to_regclass('public.transactions') IS NOT NULL AS transactions_ready,
        to_regclass('public.disputes') IS NOT NULL AS disputes_ready,
        to_regclass('public.audit_logs') IS NOT NULL AS audit_ready,
        to_regclass('public.notifications') IS NOT NULL AS notifications_ready,
        to_regclass('public.backend_storage') IS NOT NULL AS storage_ready,
        to_regclass('public.community_messages') IS NOT NULL AS community_ready,
        to_regclass('public.auth_sessions') IS NOT NULL AS sessions_ready,
        to_regclass('public.password_reset_tokens') IS NOT NULL AS reset_tokens_ready,
        to_regclass('public.api_rate_limits') IS NOT NULL AS rate_limits_ready
    `);
    const schemaReady = Object.values(check.rows[0] || {}).every(Boolean);
    if (!schemaReady) {
      throw new Error('DATABASE_SCHEMA_PREAPPLIED is true, but one or more required EOM tables are missing.');
    }
    console.log('EOM schema verified; skipping runtime DDL for the restricted application role.');
    return;
  }

  try {
    const schemaPath = path.join(process.cwd(), 'src', 'db', 'schema.sql');

    if (!fs.existsSync(schemaPath)) {
      throw new Error('SQL schema file is missing from the deployment package.');
    }

    const schema = fs.readFileSync(schemaPath, 'utf8');
    await pool.query(schema);
    console.log('EOM database schema applied successfully.');
  } catch (error: any) {
    console.error('EOM database schema setup failed:', error?.message || error);
    if (mustApplySchema) throw error;
  }
}
