import { Router } from 'express';
import { pool } from '../db/pg.js';
import { v4 as uuidv4 } from 'uuid';

const router = Router();
// The community_messages table is provisioned by src/db/schema.sql.\n// Runtime requests use the restricted application role and never run DDL.\nrouter.get('/messages', async (_req, res) => {
  try {
    if (!pool) return res.status(503).json({ error: 'Database not available' });
    const result = await pool.query('SELECT * FROM community_messages ORDER BY created_at ASC LIMIT 100');
    res.json(result.rows);
  } catch (error: any) {
    console.error('Failed to fetch community messages:', error?.message || error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

router.post('/messages', async (req, res) => {
  try {
    const { userId, username, message } = req.body || {};
    if (
      typeof userId !== 'string' || !userId.trim() ||
      typeof username !== 'string' || !username.trim() ||
      typeof message !== 'string' || !message.trim()
    ) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (message.length > 2000 || username.length > 100) {
      return res.status(400).json({ error: 'Message or username is too long.' });
    }
    if (!pool) return res.status(503).json({ error: 'Database not available' });

    const id = uuidv4();
    await pool.query(
      'INSERT INTO community_messages (id, user_id, username, message) VALUES ($1, $2, $3, $4)',
      [id, userId.trim(), username.trim(), message.trim()]
    );
    res.json({ success: true, id });
  } catch (error: any) {
    console.error('Failed to post community message:', error?.message || error);
    res.status(500).json({ error: 'Failed to post message' });
  }
});

export const communityRouter = router;
