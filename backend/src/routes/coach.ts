import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { normalizeCoachLevel, toSelfUser, type UserRow } from '../db/mappers.js';
import { getActive } from '../services/games.js';
import { coach } from '../services/engine.js';
import { applyMove, findMove, parseFen, startPosition, toFen, type Side } from '../checkers/rules.js';
import { COACH_LEVELS, type CoachLevel } from '../types.js';

/**
 * Game coach API.
 *  - Admins switch the coach on per user (users.coach_enabled); players pick how much help they want (coach_level).
 *  - The coach works in every game, rated ones included, so admins can use it as a handicap for
 *    newer players. After any game it can also give a full review.
 */

function loadCoachUser(req: FastifyRequest, reply: FastifyReply): { id: number; level: CoachLevel } | null {
  const row = getDb().prepare('SELECT id, coach_enabled, coach_level FROM users WHERE id = ?').get<{ id: number; coach_enabled: number; coach_level: string }>(req.user!.id);
  if (!row?.coach_enabled) {
    reply.code(403).send({ error: 'The coach is not enabled for your account. Ask an admin to turn it on.', code: 'coach_disabled' });
    return null;
  }
  return { id: row.id, level: normalizeCoachLevel(row.coach_level) };
}

type GameCheck = { ok: true; side: Side | null; finished: boolean } | { ok: false; status: number; error: string };

/** May this user get coaching for this game? */
function checkGame(userId: number, gameId: number | undefined): GameCheck {
  if (!gameId) return { ok: true, side: null, finished: false }; // free analysis (no game attached)
  const ag = getActive(gameId);
  const g = ag
    ? { brass_id: ag.brassId, iron_id: ag.ironId, status: ag.status }
    : getDb().prepare('SELECT brass_id, iron_id, status FROM games WHERE id = ?').get<{ brass_id: number | null; iron_id: number | null; status: string }>(gameId);
  if (!g) return { ok: false, status: 404, error: 'Game not found.' };
  const side: Side | null = g.brass_id === userId ? 'brass' : g.iron_id === userId ? 'iron' : null;
  if (!side) return { ok: false, status: 403, error: 'You are not playing in this game.' };
  return { ok: true, side, finished: g.status === 'finished' };
}

const fenSchema = z
  .string()
  .min(5)
  .max(200)
  .refine((f) => {
    try {
      parseFen(f);
      return true;
    } catch {
      return false;
    }
  }, 'invalid position');
const pathSchema = z.array(z.number().int().min(1).max(32)).min(2).max(12);

const adviseSchema = z.object({ fen: fenSchema, gameId: z.number().int().positive().optional(), hint: z.boolean().optional() });
const reviewSchema = z.object({ fenBefore: fenSchema, path: pathSchema, gameId: z.number().int().positive().optional() });
const levelSchema = z.object({ level: z.enum(COACH_LEVELS as [string, ...string[]]) });

export async function coachRoutes(app: FastifyInstance) {
  const auth = { preHandler: [app.requireAuth] };

  /** Player chooses how much help the coach gives. */
  app.patch('/api/users/me/coach', auth, async (req, reply) => {
    const parsed = levelSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid level' });
    getDb().prepare('UPDATE users SET coach_level = ? WHERE id = ?').run(parsed.data.level, req.user!.id);
    return reply.send({ user: toSelfUser(getDb().prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(req.user!.id)!) });
  });

  /**
   * Advice for the side to move. What comes back depends on the player's chosen level:
   *  feedback → nothing proactive; with hint:true, the piece to move
   *  guided   → threats, evaluation and the pieces worth moving; with hint:true, the best move
   *  full     → threats, evaluation and the coach's top moves (shown as arrows)
   */
  app.post('/api/coach/advise', auth, async (req, reply) => {
    const parsed = adviseSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid input' });
    const user = loadCoachUser(req, reply);
    if (!user) return;
    if (user.level === 'off') return reply.send({ level: 'off', advice: null });
    const { fen, gameId, hint } = parsed.data;
    const gc = checkGame(user.id, gameId);
    if (!gc.ok) return reply.code(gc.status).send({ error: gc.error });
    if (gc.side && parseFen(fen).turn !== gc.side) return reply.code(400).send({ error: 'The coach only advises on your own moves.' });

    // Guided looks at the coach's top few moves so it can point at several pieces without giving the answer away.
    const full = await coach.advise(fen, { suggestions: 3 });
    const best = full.suggestions.slice(0, 1);
    let advice;
    if (user.level === 'feedback') {
      advice = { evaluation: null, threats: [], suggestions: [], focusSquares: hint ? best.map((s) => s.path[0]) : [], nudge: hint ? full.nudge : null, tip: full.tip };
    } else if (user.level === 'guided') {
      advice = { evaluation: full.evaluation, threats: full.threats, suggestions: hint ? best : [], focusSquares: full.focusSquares, nudge: full.nudge, tip: full.tip };
    } else {
      advice = full;
    }
    return reply.send({ level: user.level, advice });
  });

  /** Grade the move the player just made and explain it. */
  app.post('/api/coach/review', auth, async (req, reply) => {
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid input' });
    const user = loadCoachUser(req, reply);
    if (!user) return;
    if (user.level === 'off') return reply.send({ level: 'off', feedback: null });
    const { fenBefore, path, gameId } = parsed.data;
    const gc = checkGame(user.id, gameId);
    if (!gc.ok) return reply.code(gc.status).send({ error: gc.error });
    if (gc.side && parseFen(fenBefore).turn !== gc.side) return reply.code(400).send({ error: 'The coach only reviews your own moves.' });
    return reply.send({ level: user.level, feedback: await coach.review(fenBefore, path) });
  });

  /** After a game: accuracy, move-quality counts and the key turning points for the player. */
  app.get('/api/coach/games/:id/review', auth, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const user = loadCoachUser(req, reply);
    if (!user) return;
    const gc = checkGame(user.id, id);
    if (!gc.ok) return reply.code(gc.status).send({ error: gc.error });
    if (!gc.finished) return reply.code(400).send({ error: 'The review is available once the game has finished.' });
    const events = getDb().prepare('SELECT ply, path FROM game_events WHERE game_id = ? ORDER BY ply ASC').all<{ ply: number; path: string }>(id);
    let pos = startPosition();
    const moves: { fenBefore: string; path: number[]; ply: number }[] = [];
    for (const e of events.slice(0, 200)) {
      const path = e.path.split(',').map(Number);
      const mv = findMove(pos, path);
      if (!mv) break;
      moves.push({ fenBefore: toFen(pos), path, ply: e.ply });
      pos = applyMove(pos, mv);
    }
    return reply.send({ review: await coach.reviewGame(moves, gc.side!) });
  });
}
