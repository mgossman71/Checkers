import { applyMove, legalMoves, notation, parseFen, rowCol, type Move, type Position, type Side } from './rules.js';

/**
 * The Automaton: a pure-JS checkers engine. Negamax with alpha-beta pruning, iterative deepening,
 * a capture extension (jumps are forced, so the search never stops in the middle of an exchange)
 * and a hand-tuned evaluation. No native code, runs entirely on the server.
 */

export type EngineLevel = 1 | 2 | 3 | 4;

const MAN = 100;
const KING = 165;
export const WIN = 100_000;

/** Central squares (standard numbering) — controlling them restricts the opponent. */
const CENTER = new Set([14, 15, 18, 19]);
const NEAR_CENTER = new Set([10, 11, 13, 16, 17, 20, 22, 23]);

/** Static evaluation from the point of view of the side to move. */
export function evaluate(pos: Position): number {
  let brass = 0;
  let iron = 0;
  let brassPieces = 0;
  let ironPieces = 0;
  let brassKings = 0;
  let ironKings = 0;
  for (let i = 0; i < 32; i++) {
    const p = pos.board[i];
    if (!p) continue;
    const n = i + 1;
    const [r, c] = rowCol(n);
    let v = p.king ? KING : MAN;
    if (!p.king) {
      // how far this man has advanced toward crowning (0..6)
      const adv = p.side === 'brass' ? r : 7 - r;
      v += adv * 4 + (adv >= 5 ? 8 : 0);
      // keeping the back row guarded stops the opponent from crowning cheaply
      if (adv === 0 && (c === 2 || c === 6 || c === 1 || c === 5)) v += 9;
    } else {
      // kings belong in the middle, not stuck on the edge
      const edge = Math.min(r, 7 - r, c, 7 - c);
      v += edge * 5;
    }
    if (CENTER.has(n)) v += 7;
    else if (NEAR_CENTER.has(n)) v += 3;
    // a piece on the side edge cannot be jumped, a small safety bonus
    if (c === 0 || c === 7) v += 2;

    if (p.side === 'brass') {
      brass += v;
      brassPieces++;
      if (p.king) brassKings++;
    } else {
      iron += v;
      ironPieces++;
      if (p.king) ironKings++;
    }
  }
  let score = brass - iron;
  // When ahead, trade down: the same material lead is worth more with fewer pieces on the board.
  const total = brassPieces + ironPieces;
  if (brassPieces !== ironPieces) {
    const lead = brassPieces > ironPieces ? 1 : -1;
    score += lead * (24 - total) * 6;
  }
  // In a kings endgame the stronger side should close in on the weaker one.
  if (brassKings + ironKings > 0 && total <= 8) score += (brassKings - ironKings) * 10;
  return pos.turn === 'brass' ? score : -score;
}

interface SearchCtx {
  deadline: number;
  nodes: number;
  aborted: boolean;
}

function search(pos: Position, depth: number, alpha: number, beta: number, ply: number, ctx: SearchCtx): number {
  if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) ctx.aborted = true;
  if (ctx.aborted) return 0;

  const moves = legalMoves(pos);
  if (moves.length === 0) return -WIN + ply; // no move = loss; prefer the slowest loss / fastest win
  const forcing = moves[0].captures.length > 0;
  // Never stop the search in the middle of a forced exchange (bounded so it terminates).
  if (depth <= 0 && !(forcing && depth > -6)) return evaluate(pos);

  orderMoves(moves);
  let best = -Infinity;
  for (const m of moves) {
    const score = -search(applyMove(pos, m), depth - 1, -beta, -alpha, ply + 1, ctx);
    if (ctx.aborted) return 0;
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function orderMoves(moves: Move[]) {
  // longer captures and crowning moves first: they are usually best and prune the most
  moves.sort((a, b) => b.captures.length - a.captures.length || Number(b.crowned) - Number(a.crowned));
}

export interface ScoredMove {
  move: Move;
  score: number;
}

/** Score every root move with an iterative-deepening search, best first. */
export function scoreMoves(pos: Position, maxDepth: number, timeMs: number): ScoredMove[] {
  const moves = legalMoves(pos);
  if (moves.length <= 1) return moves.map((move) => ({ move, score: 0 }));
  const ctx: SearchCtx = { deadline: Date.now() + timeMs, nodes: 0, aborted: false };
  let scored: ScoredMove[] = moves.map((move) => ({ move, score: 0 }));
  for (let depth = 1; depth <= maxDepth; depth++) {
    const round: ScoredMove[] = [];
    let alpha = -Infinity;
    for (const { move } of scored) {
      // full window for every root move so each one gets a real score (needed for weaker levels)
      const s = -search(applyMove(pos, move), depth - 1, -Infinity, Infinity, 1, ctx);
      if (ctx.aborted) break;
      round.push({ move, score: s });
      if (s > alpha) alpha = s;
    }
    if (ctx.aborted) break; // keep the last complete iteration
    scored = round.sort((a, b) => b.score - a.score);
    if (Math.abs(scored[0].score) > WIN - 1000) break; // forced win or loss found
  }
  return scored;
}

const LEVELS: Record<EngineLevel, { depth: number; timeMs: number; slack: number; randomChance: number }> = {
  1: { depth: 2, timeMs: 150, slack: 60, randomChance: 0.3 }, // Apprentice: often careless
  2: { depth: 4, timeMs: 300, slack: 25, randomChance: 0.08 }, // Journeyman
  3: { depth: 7, timeMs: 700, slack: 6, randomChance: 0 }, // Engineer
  4: { depth: 20, timeMs: 1400, slack: 0, randomChance: 0 }, // Master Automaton
};

export function bestMove(fen: string, level: EngineLevel): Move | null {
  const pos = parseFen(fen);
  const cfg = LEVELS[level] ?? LEVELS[2];
  const moves = legalMoves(pos);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];
  if (Math.random() < cfg.randomChance) return moves[Math.floor(Math.random() * moves.length)];
  const scored = scoreMoves(pos, cfg.depth, cfg.timeMs);
  // weaker levels pick among moves that are "nearly as good" so they don't play like a machine
  const top = scored.filter((s) => s.score >= scored[0].score - cfg.slack);
  return top[Math.floor(Math.random() * top.length)].move;
}

/** A best move for hints: the strongest move the engine finds quickly. */
export function hintMove(fen: string): { move: Move; notation: string } | null {
  const pos = parseFen(fen);
  const scored = scoreMoves(pos, 12, 500);
  if (!scored.length) return null;
  return { move: scored[0].move, notation: notation(scored[0].move) };
}

/**
 * Post-game review: how much each move gave away compared with the engine's choice.
 * Returns accuracy (0–100) and mistake/blunder counts for each side.
 */
export function analyzeGame(fens: { fenBefore: string; path: number[] }[]) {
  const perSide: Record<Side, { losses: number[]; mistakes: number; blunders: number }> = {
    brass: { losses: [], mistakes: 0, blunders: 0 },
    iron: { losses: [], mistakes: 0, blunders: 0 },
  };
  const budget = Math.max(40, Math.floor(6000 / Math.max(1, fens.length)));
  const moves: { ply: number; side: Side; loss: number; best: string | null; quality: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' }[] = [];
  fens.forEach(({ fenBefore, path }, i) => {
    const pos = parseFen(fenBefore);
    const scored = scoreMoves(pos, 6, budget);
    if (scored.length <= 1) return; // forced moves say nothing about skill
    const played = scored.find((s) => s.move.path.length === path.length && s.move.path.every((v, j) => v === path[j]));
    if (!played) return;
    const loss = Math.max(0, Math.min(600, scored[0].score - played.score));
    const side = pos.turn;
    perSide[side].losses.push(loss);
    const quality = loss <= 5 ? 'best' : loss < 30 ? 'good' : loss < 70 ? 'inaccuracy' : loss < 150 ? 'mistake' : 'blunder';
    if (quality === 'mistake') perSide[side].mistakes++;
    if (quality === 'blunder') perSide[side].blunders++;
    moves.push({ ply: i + 1, side, loss, best: loss > 5 ? notation(scored[0].move) : null, quality });
  });
  const acc = (l: number[]) => (l.length ? Math.round(l.reduce((a, x) => a + 100 * Math.exp(-x / 120), 0) / l.length) : 100);
  return {
    brass: { accuracy: acc(perSide.brass.losses), mistakes: perSide.brass.mistakes, blunders: perSide.brass.blunders },
    iron: { accuracy: acc(perSide.iron.losses), mistakes: perSide.iron.mistakes, blunders: perSide.iron.blunders },
    moves,
  };
}
