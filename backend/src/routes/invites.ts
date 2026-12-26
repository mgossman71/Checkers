import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db/client.js';

function genCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

/** Invite codes for self-registration while open registration is off. Admin only. */
export async function inviteRoutes(app: FastifyInstance) {
  const schema = z.object({ expiresInDays: z.number().int().min(1).max(365).optional() });

  app.post('/api/invites', { preHandler: [app.requireAdmin] }, async (req, reply) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'invalid input' });
    const code = genCode();
    const days = parsed.data.expiresInDays;
    getDb()
      .prepare('INSERT INTO invite_codes (code, created_by, expires_at) VALUES (?, ?, ?)')
      .run(code, req.user!.id, days ? new Date(Date.now() + days * 86_400_000).toISOString() : null);
    return reply.code(201).send({ code });
  });

  app.get('/api/invites', { preHandler: [app.requireAdmin] }, async (_req, reply) => {
    const rows = getDb()
      .prepare(
        `SELECT i.code, i.created_at, i.expires_at, u.username AS used_by
         FROM invite_codes i LEFT JOIN users u ON u.id = i.used_by
         ORDER BY i.created_at DESC`,
      )
      .all();
    return reply.send({ invites: rows });
  });
}
