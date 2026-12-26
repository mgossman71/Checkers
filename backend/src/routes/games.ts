import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { analyze } from '../services/engine.js';
import { applyMove, findMove, startPosition, toFen } from '../checkers/rules.js';
import { AUTOMATON } from '../services/games.js';

function toSummary(r: any) {
  return {
    id: r.id,
    status: r.status,
    timeControl: r.time_control,
    rated: !!r.rated,
    result: r.result,
    endReason: r.end_reason,
    brassId: r.brass_id,
    ironId: r.iron_id,
    brassUsername: r.brass_username,
    ironUsername: r.vs_computer ? AUTOMATON : r.iron_username,
    vsComputer: !!r.vs_computer,
    computerLevel: r.computer_level,
    createdAt: r.created_at,
    endedAt: r.ended_at,
    plyCount: r.ply_count,
  };
}

/** Only the two players (or an admin) may look at a game. */
function loadVisible(id: number, user: { id: number; role: string }) {
  const g = getDb()
    .prepare(
      `SELECT g.*, b.username AS brass_username, i.username AS iron_username,
              (SELECT COUNT(*) FROM game_events e WHERE e.game_id = g.id) AS ply_count
       FROM games g LEFT JOIN users b ON b.id = g.brass_id LEFT JOIN users i ON i.id = g.iron_id
       WHERE g.id = ?`,
    )
    .get<any>(id);
  if (!g) return { error: 404 as const };
  if (g.brass_id !== user.id && g.iron_id !== user.id && user.role !== 'admin') return { error: 403 as const };
  return { g };
}

export async function gameRoutes(app: FastifyInstance) {
  const auth = { preHandler: [app.requireAuth] };

  app.get('/api/games', auth, async (req, reply) => {
    const limit = Math.min(Number((req.query as { limit?: string }).limit) || 50, 200);
    const uid = req.user!.id;
    const rows = getDb()
      .prepare(
        `SELECT g.*, b.username AS brass_username, i.username AS iron_username,
                (SELECT COUNT(*) FROM game_events e WHERE e.game_id = g.id) AS ply_count
         FROM games g LEFT JOIN users b ON b.id = g.brass_id LEFT JOIN users i ON i.id = g.iron_id
         WHERE (g.brass_id = ? OR g.iron_id = ?) AND NOT (g.status = 'finished' AND g.end_reason = 'abandoned')
         ORDER BY g.created_at DESC, g.id DESC LIMIT ?`,
      )
      .all(uid, uid, limit);
    return reply.send({ games: rows.map(toSummary) });
  });

  app.get('/api/games/:id', auth, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const r = loadVisible(id, req.user!);
    if (r.error) return reply.code(r.error).send({ error: r.error === 404 ? 'not found' : 'forbidden' });
    const events = getDb()
      .prepare('SELECT ply, notation, path, captures, crowned, side, fen_after, brass_clock_ms, iron_clock_ms FROM game_events WHERE game_id = ? ORDER BY ply ASC')
      .all<any>(id);
    return reply.send({
      game: { ...toSummary(r.g), pdn: r.g.pdn },
      events: events.map((e) => ({
        ply: e.ply,
        notation: e.notation,
        path: String(e.path).split(',').map(Number),
        captures: e.captures ? String(e.captures).split(',').map(Number) : [],
        crowned: !!e.crowned,
        side: e.side,
        fenAfter: e.fen_after,
      })),
    });
  });

  app.get('/api/games/:id/analysis', auth, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const r = loadVisible(id, req.user!);
    if (r.error) return reply.code(r.error).send({ error: r.error === 404 ? 'not found' : 'forbidden' });
    if (r.g.status !== 'finished') return reply.code(400).send({ error: 'The game is still being played.' });
    const events = getDb().prepare('SELECT path FROM game_events WHERE game_id = ? ORDER BY ply ASC').all<{ path: string }>(id);
    let pos = startPosition();
    const moves: { fenBefore: string; path: number[] }[] = [];
    for (const e of events.slice(0, 160)) {
      const path = e.path.split(',').map(Number);
      const mv = findMove(pos, path);
      if (!mv) break;
      moves.push({ fenBefore: toFen(pos), path });
      pos = applyMove(pos, mv);
    }
    return reply.send({ analysis: await analyze(moves), moveCount: moves.length });
  });
}
