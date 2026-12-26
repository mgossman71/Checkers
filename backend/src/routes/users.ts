import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { ratingColumnFor, toPublicUser, type UserRow } from '../db/mappers.js';
import { onlineUserIds } from '../realtime/socket.js';
import { userAchievements } from '../services/achievements.js';
import { TIME_CONTROLS, type TimeControl } from '../types.js';

export async function userRoutes(app: FastifyInstance) {
  const auth = { preHandler: [app.requireAuth] };

  app.get('/api/users', auth, async (_req, reply) => {
    const rows = getDb().prepare('SELECT * FROM users WHERE is_active = 1 ORDER BY username COLLATE NOCASE').all<UserRow>();
    const on = new Set(onlineUserIds());
    return reply.send({ users: rows.map((r) => toPublicUser(r, on.has(r.id))) });
  });

  app.get('/api/users/leaderboard', auth, async (req, reply) => {
    const q = (req.query as { timeControl?: string }).timeControl;
    const tc: TimeControl = q && q in TIME_CONTROLS ? (q as TimeControl) : 'blitz';
    const col = ratingColumnFor(tc);
    // only players with at least one rated game in this time control
    const rows = getDb()
      .prepare(
        `SELECT u.* FROM users u
         WHERE u.is_active = 1 AND EXISTS (SELECT 1 FROM ratings_history h WHERE h.user_id = u.id AND h.time_control = ?)
         ORDER BY u.${col} DESC, u.username COLLATE NOCASE LIMIT 50`,
      )
      .all<UserRow>(tc);
    return reply.send({ timeControl: tc, leaderboard: rows.map((r) => toPublicUser(r)) });
  });

  app.get('/api/users/me/history', auth, async (req, reply) => {
    const rows = getDb()
      .prepare('SELECT time_control, rating_before, rating_after, delta, created_at FROM ratings_history WHERE user_id = ? ORDER BY created_at ASC, id ASC')
      .all(req.user!.id);
    return reply.send({ history: rows });
  });

  app.get('/api/users/me/achievements', auth, async (req, reply) => reply.send({ achievements: userAchievements(req.user!.id) }));

  app.get('/api/users/:id', auth, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(id);
    if (!row) return reply.code(404).send({ error: 'not found' });
    return reply.send({ user: toPublicUser(row, onlineUserIds().includes(row.id)) });
  });
}
