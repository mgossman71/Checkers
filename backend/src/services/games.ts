import { getDb } from '../db/client.js';
import { TIME_CONTROLS, type EndReason, type GameResult, type TimeControl } from '../types.js';
import { eloDelta, FLOOR_RATING } from '../checkers/elo.js';
import { ratingColumnFor, type UserRow } from '../db/mappers.js';
import { bestMove, type EngineLevel } from '../checkers/engine.js';
import {
  QUIET_PLY_LIMIT,
  applyMove,
  findMove,
  isProgressMove,
  legalMoves,
  notation,
  other,
  startPosition,
  toFen,
  type Position,
  type Side,
} from '../checkers/rules.js';
import { award } from './achievements.js';

export interface MoveRecord {
  ply: number;
  notation: string;
  path: number[];
  captures: number[];
  crowned: boolean;
  side: Side;
  fenBefore: string;
  fenAfter: string;
  brassClockMs: number | null;
  ironClockMs: number | null;
}

export interface ActiveGame {
  id: number;
  pos: Position;
  brassId: number | null;
  ironId: number | null;
  brassUsername: string | null;
  ironUsername: string | null;
  timeControl: TimeControl;
  rated: boolean;
  vsComputer: boolean;
  computerLevel: EngineLevel | null;
  status: 'active' | 'finished';
  result: GameResult;
  endReason: EndReason;
  clockMs: { brass: number | null; iron: number | null };
  lastMoveAt: number;
  moveRecords: MoveRecord[];
  /** plies since the last capture or man move (forty-move rule) */
  quietPlies: number;
  /** position → times seen since the last irreversible move (threefold repetition) */
  seen: Map<string, number>;
  /** side with a draw offer on the table, cleared by the next move */
  drawOfferBy: Side | null;
}

/** userId → achievement slugs newly earned. */
export type Awards = Record<number, string[]>;

const active = new Map<number, ActiveGame>();
export const AUTOMATON = 'The Automaton';

function baseClockMs(tc: TimeControl): number | null {
  const base = TIME_CONTROLS[tc].baseSeconds;
  return base > 0 ? base * 1000 : null;
}

function usernameOf(id: number | null): string | null {
  if (!id) return null;
  return getDb().prepare('SELECT username FROM users WHERE id = ?').get<{ username: string }>(id)?.username ?? null;
}

export function createGame(opts: {
  brassId: number;
  ironId: number | null;
  timeControl: TimeControl;
  rated: boolean;
  vsComputer: boolean;
  computerLevel?: EngineLevel | null;
}): number {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO games (status, time_control, rated, brass_id, iron_id, vs_computer, computer_level, started_at)
       VALUES ('active', ?, ?, ?, ?, ?, ?, datetime('now'))`,
    )
    .run(opts.timeControl, opts.rated, opts.brassId, opts.ironId, opts.vsComputer, opts.vsComputer ? opts.computerLevel ?? 2 : null);
  const id = info.lastInsertRowid;
  const pos = startPosition();
  const ag: ActiveGame = {
    id,
    pos,
    brassId: opts.brassId,
    ironId: opts.ironId,
    brassUsername: usernameOf(opts.brassId),
    ironUsername: opts.vsComputer ? AUTOMATON : usernameOf(opts.ironId),
    timeControl: opts.timeControl,
    rated: opts.rated,
    vsComputer: opts.vsComputer,
    computerLevel: opts.vsComputer ? opts.computerLevel ?? 2 : null,
    status: 'active',
    result: null,
    endReason: null,
    clockMs: { brass: baseClockMs(opts.timeControl), iron: baseClockMs(opts.timeControl) },
    lastMoveAt: Date.now(),
    moveRecords: [],
    quietPlies: 0,
    seen: new Map([[toFen(pos), 1]]),
    drawOfferBy: null,
  };
  active.set(id, ag);
  return id;
}

/** Rebuild a game from its stored moves (after a server restart, or for a finished game). */
export function loadGame(id: number): ActiveGame | null {
  const cached = active.get(id);
  if (cached) return cached;
  const db = getDb();
  const g = db
    .prepare(
      `SELECT g.*, b.username AS bu, i.username AS iu FROM games g
       LEFT JOIN users b ON b.id = g.brass_id
       LEFT JOIN users i ON i.id = g.iron_id
       WHERE g.id = ?`,
    )
    .get<any>(id);
  if (!g) return null;
  const events = db.prepare('SELECT * FROM game_events WHERE game_id = ? ORDER BY ply ASC').all<any>(id);

  let pos = startPosition();
  let quietPlies = 0;
  const seen = new Map<string, number>([[toFen(pos), 1]]);
  const moveRecords: MoveRecord[] = [];
  for (const ev of events) {
    const path = String(ev.path).split(',').map(Number);
    const mv = findMove(pos, path);
    if (!mv) break;
    const fenBefore = toFen(pos);
    if (isProgressMove(pos, mv)) {
      quietPlies = 0;
      seen.clear();
    } else quietPlies++;
    pos = applyMove(pos, mv);
    const fen = toFen(pos);
    seen.set(fen, (seen.get(fen) ?? 0) + 1);
    moveRecords.push({
      ply: ev.ply,
      notation: ev.notation,
      path: mv.path,
      captures: mv.captures,
      crowned: mv.crowned,
      side: ev.side,
      fenBefore,
      fenAfter: fen,
      brassClockMs: ev.brass_clock_ms,
      ironClockMs: ev.iron_clock_ms,
    });
  }
  const last = events.length ? events[events.length - 1] : null;
  const ag: ActiveGame = {
    id,
    pos,
    brassId: g.brass_id,
    ironId: g.iron_id,
    brassUsername: g.bu,
    ironUsername: g.vs_computer ? AUTOMATON : g.iu,
    timeControl: g.time_control,
    rated: !!g.rated,
    vsComputer: !!g.vs_computer,
    computerLevel: g.vs_computer ? ((g.computer_level ?? 2) as EngineLevel) : null,
    status: g.status === 'finished' ? 'finished' : 'active',
    result: g.result,
    endReason: g.end_reason,
    clockMs: {
      brass: last ? last.brass_clock_ms : baseClockMs(g.time_control),
      iron: last ? last.iron_clock_ms : baseClockMs(g.time_control),
    },
    // time the server was down is not charged to anyone
    lastMoveAt: Date.now(),
    moveRecords,
    quietPlies,
    seen,
    drawOfferBy: null,
  };
  active.set(id, ag);
  return ag;
}

export function getActive(id: number): ActiveGame | undefined {
  return active.get(id);
}

export function sideOf(ag: ActiveGame, userId: number): Side | null {
  if (ag.brassId === userId) return 'brass';
  if (ag.ironId === userId) return 'iron';
  return null;
}

/** Whether the side to move is the Automaton. */
export function computerToMove(ag: ActiveGame): boolean {
  return ag.vsComputer && ag.status === 'active' && ag.pos.turn === 'iron';
}

/** Clocks only start once Brass has made the first move. */
function clocksRunning(ag: ActiveGame): boolean {
  return ag.status === 'active' && ag.clockMs.brass !== null && ag.moveRecords.length > 0;
}

export interface MoveResult {
  ok: boolean;
  error?: string;
  event?: MoveRecord;
  finished?: boolean;
  awards?: Awards;
  clockMs?: { brass: number | null; iron: number | null };
}

export function makeMove(id: number, byUserId: number | null, path: number[]): MoveResult {
  const ag = loadGame(id);
  if (!ag) return { ok: false, error: 'game not found' };
  if (ag.status !== 'active') return { ok: false, error: 'game is over' };

  const side = ag.pos.turn;
  if (byUserId !== null && sideOf(ag, byUserId) !== side) return { ok: false, error: 'not your turn' };
  if (byUserId === null && !computerToMove(ag)) return { ok: false, error: 'not the computer’s turn' };

  const now = Date.now();
  if (clocksRunning(ag)) {
    ag.clockMs[side] = (ag.clockMs[side] ?? 0) - (now - ag.lastMoveAt);
    if ((ag.clockMs[side] ?? 0) <= 0) {
      ag.clockMs[side] = 0;
      const awards = finishGame(ag.id, other(side), 'timeout');
      return { ok: false, error: 'out of time', finished: true, awards, clockMs: ag.clockMs };
    }
  }

  const mv = Array.isArray(path) ? findMove(ag.pos, path.map(Number)) : null;
  if (!mv) return { ok: false, error: 'illegal move' };

  if (ag.clockMs[side] !== null) ag.clockMs[side] = (ag.clockMs[side] ?? 0) + TIME_CONTROLS[ag.timeControl].incrementSeconds * 1000;
  ag.lastMoveAt = now;

  const fenBefore = toFen(ag.pos);
  if (isProgressMove(ag.pos, mv)) {
    ag.quietPlies = 0;
    ag.seen.clear(); // an irreversible move: earlier positions can never come back
  } else ag.quietPlies++;
  ag.pos = applyMove(ag.pos, mv);
  const fenAfter = toFen(ag.pos);
  ag.seen.set(fenAfter, (ag.seen.get(fenAfter) ?? 0) + 1);
  ag.drawOfferBy = null;

  const record: MoveRecord = {
    ply: ag.moveRecords.length + 1,
    notation: notation(mv),
    path: mv.path,
    captures: mv.captures,
    crowned: mv.crowned,
    side,
    fenBefore,
    fenAfter,
    brassClockMs: ag.clockMs.brass,
    ironClockMs: ag.clockMs.iron,
  };
  ag.moveRecords.push(record);
  getDb()
    .prepare(
      `INSERT INTO game_events (game_id, ply, notation, path, captures, crowned, side, fen_after, brass_clock_ms, iron_clock_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(ag.id, record.ply, record.notation, record.path.join(','), record.captures.join(','), record.crowned, side, fenAfter, record.brassClockMs, record.ironClockMs);

  // Move achievements (any game, the Automaton's moves don't count).
  const awards: Awards = {};
  const give = (uid: number | null, slug: string) => {
    if (uid && award(uid, slug)) (awards[uid] ??= []).push(slug);
  };
  if (byUserId !== null) {
    if (mv.crowned) give(byUserId, 'crown-forge');
    if (mv.captures.length >= 3) give(byUserId, 'triple-jump');
  }

  let finished = false;
  if (legalMoves(ag.pos).length === 0) {
    merge(awards, finishGame(ag.id, side, 'no-moves'));
    finished = true;
  } else if (ag.quietPlies >= QUIET_PLY_LIMIT) {
    merge(awards, finishGame(ag.id, 'draw', 'forty-moves'));
    finished = true;
  } else if ((ag.seen.get(fenAfter) ?? 0) >= 3) {
    merge(awards, finishGame(ag.id, 'draw', 'repetition'));
    finished = true;
  }

  return { ok: true, event: record, finished, awards, clockMs: ag.clockMs };
}

function merge(into: Awards, from: Awards) {
  for (const [k, v] of Object.entries(from)) (into[Number(k)] ??= []).push(...v);
}

export function computerMove(id: number): MoveResult | null {
  const ag = active.get(id);
  if (!ag || !computerToMove(ag)) return null;
  const mv = bestMove(toFen(ag.pos), ag.computerLevel ?? 2);
  if (!mv) return null;
  return makeMove(id, null, mv.path);
}

/** Milliseconds until the side to move runs out of time, or null when no clock is running. */
export function msUntilFlag(ag: ActiveGame): number | null {
  if (!clocksRunning(ag)) return null;
  const left = ag.clockMs[ag.pos.turn];
  return left === null ? null : Math.max(0, left - (Date.now() - ag.lastMoveAt));
}

/** Called by the flag timer: ends the game on time if the side to move has run out. */
export function checkFlag(id: number): Awards | null {
  const ag = active.get(id);
  if (!ag) return null;
  const left = msUntilFlag(ag);
  if (left === null || left > 0) return null;
  const side = ag.pos.turn;
  ag.clockMs[side] = 0;
  return finishGame(id, other(side), 'timeout');
}

export function resign(id: number, byUserId: number): { ok: boolean; error?: string; awards?: Awards } {
  const ag = loadGame(id);
  if (!ag || ag.status !== 'active') return { ok: false, error: 'game is over' };
  const side = sideOf(ag, byUserId);
  if (!side) return { ok: false, error: 'not a player' };
  // Resigning before any move has been played just calls the game off.
  if (ag.moveRecords.length === 0) return { ok: true, awards: finishGame(id, null, 'abandoned') };
  return { ok: true, awards: finishGame(id, other(side), 'resignation') };
}

export function offerDraw(id: number, byUserId: number): { ok: boolean; error?: string } {
  const ag = loadGame(id);
  if (!ag || ag.status !== 'active') return { ok: false, error: 'game is over' };
  const side = sideOf(ag, byUserId);
  if (!side) return { ok: false, error: 'not a player' };
  if (ag.vsComputer) return { ok: false, error: 'The Automaton never agrees to a draw.' };
  ag.drawOfferBy = side;
  return { ok: true };
}

export function acceptDraw(id: number, byUserId: number): { ok: boolean; error?: string; awards?: Awards } {
  const ag = loadGame(id);
  if (!ag || ag.status !== 'active') return { ok: false, error: 'game is over' };
  const side = sideOf(ag, byUserId);
  if (!side || !ag.drawOfferBy || ag.drawOfferBy === side) return { ok: false, error: 'there is no draw offer to accept' };
  return { ok: true, awards: finishGame(id, 'draw', 'agreement') };
}

/** Challenge declined or withdrawn: end it without a result or rating change. */
export function abandonGame(id: number) {
  const ag = loadGame(id);
  if (ag && ag.status === 'active') finishGame(id, null, 'abandoned');
}

function buildPdn(ag: ActiveGame): string {
  const res = ag.result === 'brass' ? '1-0' : ag.result === 'iron' ? '0-1' : ag.result === 'draw' ? '1/2-1/2' : '*';
  const head =
    `[Event "Clocktower Checkers"]\n[GameType "21"]\n` +
    `[Black "${ag.brassUsername ?? 'Brass'}"]\n[White "${ag.ironUsername ?? 'Iron'}"]\n[Result "${res}"]\n\n`;
  const parts: string[] = [];
  ag.moveRecords.forEach((m, i) => parts.push(m.side === 'brass' ? `${Math.floor(i / 2) + 1}. ${m.notation}` : m.notation));
  return head + parts.join(' ') + ' ' + res;
}

export function finishGame(id: number, result: GameResult, endReason: EndReason): Awards {
  const ag = loadGame(id);
  const awards: Awards = {};
  if (!ag || ag.status === 'finished') return awards;
  ag.status = 'finished';
  ag.result = result;
  ag.endReason = endReason;
  ag.drawOfferBy = null;

  const db = getDb();
  db.prepare(`UPDATE games SET status = 'finished', result = ?, end_reason = ?, ended_at = datetime('now'), pdn = ? WHERE id = ?`).run(
    result,
    endReason,
    buildPdn(ag),
    id,
  );

  const give = (uid: number, slug: string) => {
    if (award(uid, slug)) (awards[uid] ??= []).push(slug);
  };

  if (ag.vsComputer && result === 'brass' && ag.brassId && (ag.computerLevel ?? 0) >= 3) give(ag.brassId, 'beat-automaton');

  if (ag.rated && !ag.vsComputer && ag.brassId && ag.ironId && endReason !== 'abandoned') {
    const col = ratingColumnFor(ag.timeControl);
    const apply = db.transaction(() => {
      const b = db.prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(ag.brassId);
      const i = db.prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(ag.ironId);
      if (!b || !i) return;
      const rb = b[col];
      const ri = i[col];
      const scoreB = result === 'brass' ? 1 : result === 'draw' ? 0.5 : 0;
      const newB = Math.max(FLOOR_RATING, rb + eloDelta(rb, ri, scoreB, b.games_played));
      const newI = Math.max(FLOOR_RATING, ri + eloDelta(ri, rb, 1 - scoreB, i.games_played));
      const upd = db.prepare(`UPDATE users SET ${col} = ?, games_played = games_played + 1, wins = wins + ?, losses = losses + ?, draws = draws + ? WHERE id = ?`);
      upd.run(newB, result === 'brass' ? 1 : 0, result === 'iron' ? 1 : 0, result === 'draw' ? 1 : 0, b.id);
      upd.run(newI, result === 'iron' ? 1 : 0, result === 'brass' ? 1 : 0, result === 'draw' ? 1 : 0, i.id);
      const hist = db.prepare('INSERT INTO ratings_history (user_id, game_id, time_control, rating_before, rating_after, delta) VALUES (?, ?, ?, ?, ?, ?)');
      hist.run(b.id, id, ag.timeControl, rb, newB, newB - rb);
      hist.run(i.id, id, ag.timeControl, ri, newI, newI - ri);
      return [
        { u: b, rating: newB, won: result === 'brass' },
        { u: i, rating: newI, won: result === 'iron' },
      ];
    });
    for (const p of apply() ?? []) {
      give(p.u.id, 'first-game');
      if (p.won) give(p.u.id, 'first-win');
      const played = p.u.games_played + 1;
      if (played >= 10) give(p.u.id, 'ten-games');
      if (played >= 50) give(p.u.id, 'fifty-games');
      if (p.rating >= 1500) give(p.u.id, 'rating-1500');
      if (p.rating >= 1800) give(p.u.id, 'rating-1800');
    }
  }
  return awards;
}

export interface Snapshot {
  id: number;
  fen: string;
  turn: Side;
  status: ActiveGame['status'];
  result: GameResult;
  endReason: EndReason;
  timeControl: TimeControl;
  rated: boolean;
  vsComputer: boolean;
  computerLevel: EngineLevel | null;
  brass: { id: number | null; username: string | null };
  iron: { id: number | null; username: string | null };
  clocks: { brass: number | null; iron: number | null };
  clocksRunning: boolean;
  lastMove: { path: number[]; captures: number[]; side: Side; notation: string; crowned: boolean } | null;
  ply: number;
  quietPlies: number;
  drawOfferBy: Side | null;
  moves: { notation: string; side: Side; path: number[]; captures: number[]; crowned: boolean }[];
}

/** Clocks as of right now: the side to move has been using time since the last move. */
function liveClocks(ag: ActiveGame) {
  const c = { ...ag.clockMs };
  if (clocksRunning(ag)) {
    const key = ag.pos.turn;
    c[key] = Math.max(0, (c[key] ?? 0) - (Date.now() - ag.lastMoveAt));
  }
  return c;
}

export function snapshot(ag: ActiveGame): Snapshot {
  const last = ag.moveRecords[ag.moveRecords.length - 1];
  return {
    id: ag.id,
    fen: toFen(ag.pos),
    turn: ag.pos.turn,
    status: ag.status,
    result: ag.result,
    endReason: ag.endReason,
    timeControl: ag.timeControl,
    rated: ag.rated,
    vsComputer: ag.vsComputer,
    computerLevel: ag.computerLevel,
    brass: { id: ag.brassId, username: ag.brassUsername },
    iron: { id: ag.ironId, username: ag.ironUsername },
    clocks: liveClocks(ag),
    clocksRunning: clocksRunning(ag),
    lastMove: last ? { path: last.path, captures: last.captures, side: last.side, notation: last.notation, crowned: last.crowned } : null,
    ply: ag.moveRecords.length,
    quietPlies: ag.quietPlies,
    drawOfferBy: ag.drawOfferBy,
    moves: ag.moveRecords.map((m) => ({ notation: m.notation, side: m.side, path: m.path, captures: m.captures, crowned: m.crowned })),
  };
}

export function getSnapshot(id: number): Snapshot | null {
  const ag = loadGame(id);
  return ag ? snapshot(ag) : null;
}

/** Games still in progress at boot, so their flag timers and Automaton turns can resume. */
export function activeGameIds(): number[] {
  return getDb().prepare("SELECT id FROM games WHERE status = 'active'").all<{ id: number }>().map((r) => r.id);
}
