import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { hashPassword } from '../auth/password.js';
import { toAdminUser, type UserRow } from '../db/mappers.js';
import { disconnectUser, notifyAccountChanged } from '../realtime/socket.js';
import { firstIssue, usernameSchema } from './auth.js';
import { COACH_LEVELS } from '../types.js';

const createSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'player']).default('player'),
  coachEnabled: z.boolean().default(false),
});

const updateSchema = z
  .object({
    username: usernameSchema.optional(),
    email: z.string().trim().email().optional(),
    role: z.enum(['admin', 'player']).optional(),
    isActive: z.boolean().optional(),
    coachEnabled: z.boolean().optional(),
    coachLevel: z.enum(COACH_LEVELS as [string, ...string[]]).optional(),
    password: z.string().min(8).max(128).optional(),
  })
  .strict();

function getUser(id: number) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(id);
}

/** Number of active admins other than `exceptId`. */
function otherActiveAdmins(exceptId: number): number {
  return getDb().prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?").get<{ c: number }>(exceptId)!.c;
}

/**
 * User management. Admin only. Guard rails:
 *  - an admin can't demote, deactivate or delete themselves (so nobody locks themselves out)
 *  - the last active admin can't be demoted, deactivated or deleted
 *  - users with games on record are deactivated rather than deleted, so history is kept
 */
export async function adminRoutes(app: FastifyInstance) {
  const admin = { preHandler: [app.requireAdmin] };

  app.get('/api/admin/users', admin, async (_req, reply) => {
    const rows = getDb().prepare('SELECT * FROM users ORDER BY username COLLATE NOCASE').all<UserRow>();
    return reply.send({ users: rows.map(toAdminUser) });
  });

  app.post('/api/admin/users', admin, async (req, reply) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: firstIssue(parsed.error) });
    const { username, email, password, role, coachEnabled } = parsed.data;
    const db = getDb();
    if (db.prepare('SELECT 1 FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(username, email)) {
      return reply.code(409).send({ error: 'That username or email is already in use.' });
    }
    const id = db
      .prepare('INSERT INTO users (username, email, password_hash, role, coach_enabled) VALUES (?, ?, ?, ?, ?)')
      .run(username, email, await hashPassword(password), role, coachEnabled).lastInsertRowid;
    return reply.code(201).send({ user: toAdminUser(getUser(id)!) });
  });

  app.patch('/api/admin/users/:id', admin, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const target = getUser(id);
    if (!target) return reply.code(404).send({ error: 'User not found.' });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: firstIssue(parsed.error) });
    const p = parsed.data;
    const self = id === req.user!.id;

    if (self && (p.role === 'player' || p.isActive === false)) {
      return reply.code(400).send({ error: "You can't demote or deactivate your own account." });
    }
    const losingAdmin = (p.role === 'player' && target.role === 'admin') || (p.isActive === false && target.role === 'admin' && !!target.is_active);
    if (losingAdmin && otherActiveAdmins(id) === 0) return reply.code(400).send({ error: 'There must always be at least one active admin.' });

    const db = getDb();
    if (p.username || p.email) {
      const clash = db.prepare('SELECT 1 FROM users WHERE id <> ? AND (lower(username) = lower(?) OR lower(email) = lower(?))').get(id, p.username ?? '', p.email ?? '');
      if (clash) return reply.code(409).send({ error: 'That username or email is already in use.' });
    }

    const sets: string[] = [];
    const vals: (string | number)[] = [];
    const set = (col: string, v: string | number) => {
      sets.push(`${col} = ?`);
      vals.push(v);
    };
    if (p.username !== undefined) set('username', p.username);
    if (p.email !== undefined) set('email', p.email);
    if (p.role !== undefined) set('role', p.role);
    if (p.isActive !== undefined) set('is_active', p.isActive ? 1 : 0);
    if (p.coachEnabled !== undefined) set('coach_enabled', p.coachEnabled ? 1 : 0);
    if (p.coachLevel !== undefined) set('coach_level', p.coachLevel);
    if (p.password !== undefined) set('password_hash', await hashPassword(p.password));
    if (sets.length) db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);

    // A deactivated user is signed out everywhere right away (auth also checks is_active).
    if (p.isActive === false) disconnectUser(id);
    else if (sets.length) notifyAccountChanged(id); // e.g. promoted, or coach switched on: their screen updates live
    return reply.send({ user: toAdminUser(getUser(id)!) });
  });

  app.delete('/api/admin/users/:id', admin, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const target = getUser(id);
    if (!target) return reply.code(404).send({ error: 'User not found.' });
    if (id === req.user!.id) return reply.code(400).send({ error: "You can't delete your own account." });
    if (target.role === 'admin' && target.is_active && otherActiveAdmins(id) === 0) {
      return reply.code(400).send({ error: 'There must always be at least one active admin.' });
    }
    const { c } = getDb().prepare("SELECT COUNT(*) AS c FROM games WHERE (brass_id = ? OR iron_id = ?) AND end_reason IS NOT 'abandoned'").get<{ c: number }>(id, id)!;
    if (c > 0) {
      return reply.code(409).send({ error: `${target.username} has ${c} game${c === 1 ? '' : 's'} on record. Deactivate the account instead so their games are kept.` });
    }
    disconnectUser(id);
    getDb().prepare('DELETE FROM users WHERE id = ?').run(id);
    return reply.send({ ok: true });
  });
}
