import type { Request, Response } from 'express';
import { handleVercelApiRequest } from '../../../../src/server/vercelApiHandler.js';

/**
 * Vercel filesystem route for four-segment API requests such as:
 * /api/admin/listings/:id/moderate
 * /api/admin/users/:id/toggle-active
 * /api/admin/transactions/:id/verify
 */
function read(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? '').trim();
  return typeof value === 'string' ? value.trim() : '';
}

export default async function handler(req: Request, res: Response): Promise<void> {
  const resource = read(req.query.resource);
  const action = read(req.query.action);
  const param = read(req.query.param);
  const operation = read(req.query.operation);

  if (!resource || !action || !param || !operation) {
    res.status(400).json({ error: 'Invalid EOM API route.' });
    return;
  }

  await handleVercelApiRequest(req, res, [resource, action, param, operation]);
}
