import { Router, Response } from 'express';
import { getProfileAvatarDataUrl } from '../services/profile/profileImageService.js';

export const profileRouter = Router();

/**
 * Marketplace seller portraits are public profile images. Keep the original
 * base64 payload in PostgreSQL, but stream image bytes rather than repeating
 * a large data URL in every marketplace listing response.
 */
profileRouter.get('/avatar/:userId', (req, res: Response) => {
  const dataUrl = getProfileAvatarDataUrl(req.params.userId);
  const match = dataUrl?.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);

  if (!match) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.redirect(302, '/logo.jpg');
  }

  const mimeType = match[1];
  const imageBytes = Buffer.from(match[2], 'base64');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Length', String(imageBytes.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  return res.status(200).send(imageBytes);
});
