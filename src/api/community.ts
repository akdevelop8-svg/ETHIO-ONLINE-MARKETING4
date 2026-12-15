import { Router } from 'express';
import { pool } from '../db/pg.js';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth, AuthRequest } from '../middleware/authMiddleware.js';
import { User } from '../types/index.js';

const router = Router();

router.get('/messages', async (_req, res) => {
  try {
    if (!pool) return res.status(503).json({ error: 'Database not available' });
    const result = await pool.query('SELECT * FROM community_messages ORDER BY created_at ASC LIMIT 100');
    res.json(result.rows);
  } catch (error: any) {
    console.error('Failed to fetch community messages:', error?.message || error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

router.post('/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.user as User;
    const { message } = req.body || {};
    if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'A message is required.' });
    if (message.length > 2000) return res.status(400).json({ error: 'Message is too long.' });
    if (!pool) return res.status(503).json({ error: 'Database not available' });

    const id = uuidv4();
    const username = user.fullName || user.username || user.email;
    await pool.query(
      'INSERT INTO community_messages (id, user_id, username, message) VALUES ($1, $2, $3, $4)',
      [id, user.id, username, message.trim()]
    );
    res.json({ success: true, id });
  } catch (error: any) {
    console.error('Failed to post community message:', error?.message || error);
    res.status(500).json({ error: 'Failed to post message' });
  }
});

export const communityRouter = router;