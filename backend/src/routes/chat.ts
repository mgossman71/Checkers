import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { HALL, dmChannel, dmPartner, history, markRead, overview } from '../services/chat.js';

/** Lobby chat history + unread tracking. Sending happens over the socket (chat:hall:send / chat:dm:send). */
export async function chatRoutes(app: FastifyInstance) {
  const auth = { preHandler: [app.requireAuth] };
  const before = (q: unknown) => {
    const n = Number((q as { before?: string })?.before);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };

  app.get('/api/chat/overview', auth, async (req, reply) => reply.send(overview(req.user!.id)));

  app.get('/api/chat/hall', auth, async (req, reply) => reply.send({ messages: history(HALL, before(req.query)) }));

  app.get('/api/chat/dm/:userId', auth, async (req, reply) => {
    const other = Number((req.params as { userId: string }).userId);
    if (other === req.user!.id || !getDb().prepare('SELECT 1 FROM users WHERE id = ?').get(other)) return reply.code(404).send({ error: 'User not found.' });
    return reply.send({ messages: history(dmChannel(req.user!.id, other), before(req.query)) });
  });

  const readSchema = z.object({ channel: z.string().max(40), lastId: z.number().int().nonnegative() });
  app.post('/api/chat/read', auth, async (req, reply) => {
    const parsed = readSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid input' });
    const { channel, lastId } = parsed.data;
    // you can only mark the hall or your own DM threads as read
    if (channel !== HALL && dmPartner(channel, req.user!.id) == null) return reply.code(403).send({ error: 'forbidden' });
    markRead(req.user!.id, channel, lastId);
    return reply.send({ ok: true });
  });
}
