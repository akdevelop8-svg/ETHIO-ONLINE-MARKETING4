import type { Request, Response } from 'express';
import { handleVercelApiRequest } from '../../../src/server/vercelApiHandler.js';

/**
 * Three-segment API route used by provider callbacks such as
 * /api/webhooks/payment/:provider. Keep it explicit for Vercel filesystem routing.
 */
export default async function handler(req: Request, res: Response): Promise<void> {
  const read = (value: unknown): string =>
    Array.isArray(value) ? String(value[0] ?? '').trim() :
    typeof value === 'string' ? value.trim() : '';

  const resource = read(req.query.resource) || 'webhooks';
  const action = read(req.query.action) || 'payment';
  const param = read(req.query.param) || read(req.query.provider);

  await handleVercelApiRequest(req, res, [resource, action, param]);
}
