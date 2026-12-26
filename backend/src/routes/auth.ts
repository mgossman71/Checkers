import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { toSelfUser, type UserRow } from '../db/mappers.js';
import { config } from '../config.js';
import { disconnectSession } from '../realtime/socket.js';

export const usernameSchema = z.string().trim().min(2).max(24).regex(/^[a-zA-Z0-9_.-]+$/, 'letters, numbers, . _ - only');

const registerSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  inviteCode: z.string().trim().toUpperCase().optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const setupSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

export function firstIssue(err: z.ZodError): string {
  const i = err.issues[0];
  if (!i) return 'Invalid input.';
  const field = i.path.join('.');
  if (field === 'password' && i.code === 'too_small') return 'Password must be at least 8 characters.';
  if (field === 'email') return 'Enter a valid email address.';
  if (field === 'username') return i.code === 'invalid_string' ? 'Username may only use letters, numbers, . _ -' : 'Username must be 2–24 characters.';
  return field ? `${field}: ${i.message}` : i.message;
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: firstIssue(parsed.error) });
    const { username, email, password, inviteCode } = parsed.data;
    const db = getDb();

    if (!config.allowOpenRegistration) {
      const code = inviteCode
        ? db.prepare('SELECT code, used_by, expires_at FROM invite_codes WHERE code = ?').get<{ code: string; used_by: number | null; expires_at: string | null }>(inviteCode)
        : undefined;
      if (!code || code.used_by || (code.expires_at && new Date(code.expires_at).getTime() < Date.now())) {
        return reply.code(403).send({ error: 'A valid, unused invite code is required.' });
      }
    }
    if (db.prepare('SELECT 1 FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(username, email)) {
      return reply.code(409).send({ error: 'That username or email is already in use.' });
    }

    const hash = await hashPassword(password);
    const uid = db.prepare("INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'player')").run(username, email, hash).lastInsertRowid;
    if (inviteCode) db.prepare('UPDATE invite_codes SET used_by = ? WHERE code = ?').run(uid, inviteCode);

    app.startSession(reply, { uid, role: 'player' });
    return reply.code(201).send({ user: toSelfUser(db.prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(uid)!) });
  });

  app.post('/api/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Enter your username and password.' });
    const { username, password } = parsed.data;
    const row = getDb().prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get<UserRow>(username);
    if (!row || !row.is_active || !(await verifyPassword(password, row.password_hash))) {
      return reply.code(401).send({ error: 'Wrong username or password.' });
    }
    app.startSession(reply, { uid: row.id, role: row.role });
    return reply.send({ user: toSelfUser(row) });
  });

  app.post('/api/auth/logout', async (req, reply) => {
    disconnectSession(req.token); // drop this session's live sockets so it leaves "online" immediately
    app.endSession(reply);
    return reply.send({ ok: true });
  });

  app.get('/api/auth/me', { preHandler: [app.requireAuth] }, async (req, reply) => {
    return reply.send({ user: toSelfUser(getDb().prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(req.user!.id)!) });
  });

  // ---- First-run setup: only usable while the database has no users at all ----
  app.get('/api/setup/status', async (_req, reply) => {
    const { c } = getDb().prepare('SELECT COUNT(*) AS c FROM users').get<{ c: number }>()!;
    return reply.send({ needsSetup: c === 0 });
  });

  app.post('/api/setup', async (req, reply) => {
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: firstIssue(parsed.error) });
    const db = getDb();
    const hash = await hashPassword(parsed.data.password);
    // Atomic check-and-insert so two simultaneous setup requests can't both create an admin.
    const uid = db.transaction(() => {
      if (db.prepare('SELECT COUNT(*) AS c FROM users').get<{ c: number }>()!.c > 0) return null;
      return db
        .prepare("INSERT INTO users (username, email, password_hash, role, coach_enabled) VALUES (?, ?, ?, 'admin', 1)")
        .run(parsed.data.username, parsed.data.email, hash).lastInsertRowid;
    })();
    if (uid === null) return reply.code(409).send({ error: 'Setup has already been completed.' });
    app.startSession(reply, { uid, role: 'admin' });
    return reply.code(201).send({ user: toSelfUser(db.prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(uid)!) });
  });

  app.get('/api/auth/registration-mode', async (_req, reply) => reply.send({ openRegistration: config.allowOpenRegistration }));
}
