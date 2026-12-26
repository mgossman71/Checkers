import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import { config } from '../config.js';
import { signToken, verifyToken, type TokenPayload } from '../auth/token.js';
import { getDb } from '../db/client.js';
import { mapUser, type UserRow } from '../db/mappers.js';
import type { User } from '../types.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
    token: string | null;
  }
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    startSession: (reply: FastifyReply, payload: TokenPayload) => void;
    endSession: (reply: FastifyReply) => void;
  }
}

function readCookie(req: FastifyRequest): string | null {
  const raw = req.cookies?.[config.cookieName];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const authPlugin = fp(async (app: FastifyInstance) => {
  await app.register(cookie);
  if (config.publicBaseUrl) await app.register(cors, { origin: config.publicBaseUrl, credentials: true });

  app.decorateRequest('user', null);
  app.decorateRequest('token', null);

  app.decorate('startSession', (reply: FastifyReply, payload: TokenPayload) => {
    reply.setCookie(config.cookieName, signToken(payload), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      maxAge: 60 * 60 * 24 * 30,
    });
  });

  app.decorate('endSession', (reply: FastifyReply) => {
    reply.clearCookie(config.cookieName, { path: '/' });
  });

  app.decorate('authenticate', async (req: FastifyRequest) => {
    const token = readCookie(req);
    req.token = token;
    if (!token) return;
    const payload = verifyToken(token);
    if (!payload) return;
    const row = getDb().prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get<UserRow>(payload.uid);
    if (row) req.user = mapUser(row);
  });

  app.decorate('requireAuth', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user) reply.code(401).send({ error: 'unauthorized' });
  });

  app.decorate('requireAdmin', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user) return void reply.code(401).send({ error: 'unauthorized' });
    if (req.user.role !== 'admin') reply.code(403).send({ error: 'forbidden' });
  });
});

export default authPlugin;
