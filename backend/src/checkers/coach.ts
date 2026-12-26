import { WIN, scoreMoves, type ScoredMove } from './engine.js';
import {
  applyMove,
  countPieces,
  findMove,
  legalMoves,
  notation,
  other,
  parseFen,
  rowCol,
  type Move,
  type Position,
  type Side,
} from './rules.js';

/**
 * The game coach. Built on the Automaton's search, plus checkers-specific pattern detectors that
 * turn engine numbers into plain-English coaching: pieces about to be jumped, multi-jump chances,
 * "give one, take two" shots, men racing to crown, the back-row bridge, trading down when ahead.
 */

export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface CoachSuggestion {
  notation: string;
  path: number[];
  /** score for the mover (100 = one man) */
  score: number;
  reasons: string[];
}

export interface Threat {
  message: string;
  /** squares to highlight: the piece in danger first, then the attacker */
  squares: number[];
  severity: 'info' | 'warning' | 'danger';
}

export interface PositionAdvice {
  evaluation: { score: number; summary: string };
  threats: Threat[];
  suggestions: CoachSuggestion[];
  /** start squares of the suggested moves: "pieces worth a look" */
  focusSquares: number[];
  /** what to look for, without giving the move away */
  nudge: string | null;
  tip: string | null;
}

export interface MoveFeedback {
  notation: string;
  path: number[];
  quality: MoveQuality;
  /** how much worse than the best move (100 = one man) */
  loss: number;
  best: { notation: string; path: number[] } | null;
  headline: string;
  details: string[];
}

const NAME: Record<Side, string> = { brass: 'the Cog Crew', iron: 'the Iron Legion' };
const SHORT: Record<Side, string> = { brass: 'Brass', iron: 'Iron' };
const WIN_ZONE = WIN - 1000;
const isWin = (s: number) => s >= WIN_ZONE;
const isLoss = (s: number) => s <= -WIN_ZONE;
const CENTER = new Set([14, 15, 18, 19]);
/** The back-row "bridge": two squares that, kept at home, stop the enemy crowning cheaply. */
const BRIDGE: Record<Side, [number, number]> = { brass: [1, 3], iron: [30, 32] };

const COACH_DEPTH = 9;
const COACH_MS = 450;

/* ---------------------------------------------------------------- helpers */

function as(pos: Position, turn: Side): Position {
  return { board: pos.board, turn };
}

/** Captures `side` could make if it were their move. */
function jumpsFor(pos: Position, side: Side): Move[] {
  return legalMoves(as(pos, side)).filter((m) => m.captures.length > 0);
}

/** Squares of `side`'s pieces the opponent could jump right now (if it were their move). */
function capturable(pos: Position, side: Side): Set<number> {
  const out = new Set<number>();
  for (const j of jumpsFor(pos, other(side))) for (const c of j.captures) out.add(c);
  return out;
}

function pieceName(pos: Position, sq: number) {
  return pos.board[sq - 1]?.king ? `king on ${sq}` : `piece on ${sq}`;
}

function list(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function longest(moves: Move[]): Move | undefined {
  return [...moves].sort((a, b) => b.captures.length - a.captures.length)[0];
}

/** How a man is doing on its way to the far row (0 = home row, 7 = crowned). */
function advance(side: Side, sq: number) {
  const r = rowCol(sq)[0];
  return side === 'brass' ? r : 7 - r;
}

const WORDS = ['', 'a single', 'a double', 'a triple', 'a four-piece', 'a five-piece'];

/* ---------------------------------------------------------------- explanations */

/** Why a move is good, in a few words each. */
export function explainMove(pos: Position, m: Move): string[] {
  const mover = pos.turn;
  const opp = other(mover);
  const piece = pos.board[m.path[0] - 1]!;
  const to = m.path[m.path.length - 1];
  const after = applyMove(pos, m);
  const reasons: string[] = [];

  if (legalMoves(after).length === 0) return ['wins the game: they are left without a move'];

  if (m.captures.length >= 2) reasons.push(`is ${WORDS[Math.min(m.captures.length, 5)]} jump, taking ${m.captures.length} pieces`);
  else if (m.captures.length === 1) reasons.push(pos.board[m.captures[0] - 1]?.king ? 'captures a king' : 'captures a piece');
  if (m.crowned) reasons.push('crowns a new king');

  // What can they do back?
  const theirJumps = legalMoves(after).filter((x) => x.captures.length > 0);
  if (theirJumps.length) {
    // A shot: we give something up, they must take, and we jump back more.
    let worstNet = Infinity;
    let lost = 0;
    for (const j of theirJumps) {
      const back = longest(jumpsFor(applyMove(after, j), mover));
      const net = (back?.captures.length ?? 0) - j.captures.length;
      if (net < worstNet) {
        worstNet = net;
        lost = j.captures.length;
      }
    }
    if (worstNet > 0) reasons.push(`offers ${lost === 1 ? 'a piece' : `${lost} pieces`} to set up a ${lost + worstNet}-for-${lost} shot`);
    else if (worstNet === 0 && !m.captures.length) reasons.push('offers an even trade');
  }

  // Safety compared with before the move.
  const before = capturable(pos, mover);
  const now = capturable(after, mover);
  if (before.has(m.path[0]) && !now.has(to)) reasons.push(`moves your threatened ${piece.king ? 'king' : 'piece'} out of danger`);
  else {
    const saved = [...before].filter((sq) => sq !== m.path[0] && !now.has(sq) && after.board[sq - 1]?.side === mover);
    if (saved.length && !m.captures.length) reasons.push(`covers your ${pieceName(pos, saved[0])}`);
  }

  if (!piece.king && !m.crowned && advance(mover, to) >= 5 && !now.has(to)) reasons.push('heads for the king row');
  if (piece.king && !m.captures.length) {
    const near = legalMoves(as(after, mover)).some((x) => x.path[0] === to && x.captures.length);
    reasons.push(near ? 'brings your king in to attack' : 'puts your king to work');
  }
  if (CENTER.has(to) && !m.captures.length && !now.has(to)) reasons.push('takes a centre square');
  const c = rowCol(to)[1];
  if ((c === 0 || c === 7) && !m.captures.length && !piece.king) reasons.push('moves to the edge, where it cannot be jumped');

  // When ahead, simplifying is good.
  const cnt = countPieces(after);
  const mine = cnt[mover].men + cnt[mover].kings;
  const theirs = cnt[opp].men + cnt[opp].kings;
  if (m.captures.length && mine > theirs && mine + theirs <= 12 && !reasons.some((r) => r.includes('shot'))) reasons.push('trades down while you are ahead');

  if (!reasons.length) reasons.push(now.size === 0 ? 'keeps all your pieces safe' : 'keeps your position solid');
  return reasons.slice(0, 3);
}

/** Turn the best move's main idea into a hint that points the way without naming the move. */
export function nudgeFor(reasons: string[]): string {
  const r = reasons[0] ?? '';
  if (r.startsWith('wins the game')) return 'You can finish the game now. Look for a move that leaves them stuck.';
  if (r.includes('jump, taking')) return 'A multi-jump is available. Follow the longest chain of captures.';
  if (r === 'captures a king') return 'One of their kings can be captured.';
  if (r === 'captures a piece') return 'You must capture. Pick the jump that leaves your pieces safest.';
  if (r.startsWith('crowns')) return 'One of your men can reach the king row.';
  if (r.includes('shot')) return 'Look for a sacrifice: give one piece so you can jump back more.';
  if (r.startsWith('offers an even trade')) return 'A trade is available here.';
  if (r.includes('out of danger')) return 'One of your pieces can be jumped. Move it to safety.';
  if (r.startsWith('covers')) return 'One of your pieces can be jumped. Cover it by filling the landing square.';
  if (r.startsWith('heads for the king row')) return 'Push a man toward the king row.';
  if (r.includes('king')) return 'Put your king to work: kings hunt loose men from behind.';
  if (r.startsWith('takes a centre')) return 'Fight for the centre squares (14, 15, 18, 19).';
  if (r.includes('edge')) return 'An edge square is safe from capture.';
  return 'No tactics right now. Make a safe move and keep your back row guarded.';
}

function evalSummary(score: number, mover: Side): string {
  if (isWin(score)) return 'You have a forced win!';
  if (isLoss(score)) return `${SHORT[other(mover)]} has a forced win. Make it as hard as you can.`;
  const a = Math.abs(score);
  const who = score > 0 ? 'You are' : `${SHORT[other(mover)]} is`;
  if (a < 30) return 'The position is about equal.';
  if (a < 90) return `${who} slightly better.`;
  if (a < 220) return `${who} clearly better.`;
  return `${who} winning.`;
}

/** Score of the only legal move: search the position after it from the opponent's side. */
function scoreForced(pos: Position, m: Move): number {
  const after = applyMove(pos, m);
  const replies = scoreMoves(after, COACH_DEPTH, COACH_MS);
  if (!replies.length) return WIN;
  if (replies.length === 1) {
    const deeper = scoreMoves(applyMove(after, replies[0].move), COACH_DEPTH - 1, COACH_MS);
    return deeper.length ? deeper[0].score : -WIN;
  }
  return -replies[0].score;
}

/* ---------------------------------------------------------------- advice */

/** Advice for the side to move: dangers, the coach's candidate moves, and a short tip. */
export function adviseOnPosition(fen: string, opts: { suggestions: number }): PositionAdvice {
  const pos = parseFen(fen);
  const mover = pos.turn;
  const opp = other(mover);
  const moves = legalMoves(pos);
  if (!moves.length) return { evaluation: { score: 0, summary: 'The game is over.' }, threats: [], suggestions: [], focusSquares: [], nudge: null, tip: null };

  const scored: ScoredMove[] = moves.length === 1 ? [{ move: moves[0], score: scoreForced(pos, moves[0]) }] : scoreMoves(pos, COACH_DEPTH, COACH_MS);
  const bestScore = scored[0].score;

  // --- dangers -------------------------------------------------------------
  const threats: Threat[] = [];
  const theirs = jumpsFor(pos, opp);
  const big = longest(theirs);
  if (big && big.captures.length >= 2) {
    threats.push({
      message: `Watch out: ${SHORT[opp]} is threatening ${WORDS[Math.min(big.captures.length, 5)]} jump (${notation(big)}) that would take ${big.captures.length} of your pieces.`,
      squares: [...big.captures, big.path[0]],
      severity: 'danger',
    });
  }
  for (const j of theirs) {
    for (const sq of j.captures) {
      if (threats.some((t) => t.squares.includes(sq))) continue;
      const king = pos.board[sq - 1]?.king;
      threats.push({
        message: `Your ${pieceName(pos, sq)} can be jumped (${SHORT[opp]} would play ${notation(j)}).`,
        squares: [sq, j.path[0]],
        severity: king ? 'danger' : 'warning',
      });
    }
    if (threats.length >= 3) break;
  }
  // an enemy man one step from crowning
  if (threats.length < 3) {
    for (let sq = 1; sq <= 32; sq++) {
      const p = pos.board[sq - 1];
      if (!p || p.side !== opp || p.king || advance(opp, sq) !== 6) continue;
      if (legalMoves(as(pos, opp)).some((m) => m.path[0] === sq && m.crowned)) {
        threats.push({ message: `${SHORT[opp]}'s man on ${sq} is one step from crowning.`, squares: [sq], severity: 'info' });
        break;
      }
    }
  }
  if (moves[0].captures.length && moves.length > 1) {
    threats.push({ message: 'A capture is compulsory, but you can choose which one. Think about what each jump leaves behind.', squares: [], severity: 'info' });
  }

  // --- candidate moves -----------------------------------------------------
  const top = scored.filter((s, i) => i === 0 || (bestScore - s.score <= 25 && !isWin(bestScore))).slice(0, opts.suggestions);
  const suggestions: CoachSuggestion[] = top.map((s) => ({ notation: notation(s.move), path: s.move.path, score: s.score, reasons: explainMove(pos, s.move) }));

  // --- tip -----------------------------------------------------------------
  const cnt = countPieces(pos);
  const mine = cnt[mover].men + cnt[mover].kings;
  const them = cnt[opp].men + cnt[opp].kings;
  const [b1, b2] = BRIDGE[mover];
  const bridgeHome = pos.board[b1 - 1]?.side === mover && pos.board[b2 - 1]?.side === mover;
  let tip: string | null = null;
  if (isWin(bestScore)) tip = 'There is a forced win here. Look at every capture and every sacrifice.';
  else if (mine + them >= 22) tip = `Opening plan: fight for the centre and keep your pieces on ${b1} and ${b2} (the "bridge") at home as long as you can.`;
  else if (cnt[mover].kings && !cnt[opp].kings) tip = 'You have a king and they do not: use it to attack their men from behind.';
  else if (mine > them && mine + them <= 12) tip = 'You are ahead. Trade pieces: fewer pieces make a material lead easier to win.';
  else if (bridgeHome && mine + them <= 14) tip = `Your bridge on ${b1} and ${b2} has done its job. Those men can join the fight now.`;

  return {
    evaluation: { score: bestScore, summary: evalSummary(bestScore, mover) },
    threats: threats.slice(0, 3),
    suggestions,
    focusSquares: [...new Set(suggestions.map((s) => s.path[0]))],
    nudge: suggestions[0] ? nudgeFor(suggestions[0].reasons) : null,
    tip,
  };
}

/* ---------------------------------------------------------------- grading */

function quality(loss: number, playedIsBest: boolean): MoveQuality {
  if (playedIsBest || loss <= 8) return 'best';
  if (loss <= 30) return 'good';
  if (loss <= 70) return 'inaccuracy';
  if (loss <= 150) return 'mistake';
  return 'blunder';
}

const HEADLINE: Record<MoveQuality, string[]> = {
  best: ['Excellent move!', 'Spot on, that is the move the coach would play.', 'Great find!'],
  good: ['Good move.', 'Solid choice.', 'Nicely played.'],
  inaccuracy: ['A small inaccuracy.', 'Playable, but there was something better.'],
  mistake: ['That was a mistake.', 'Careful, that move costs you.'],
  blunder: ['Blunder!', 'Ouch, that move gives a lot away.'],
};

function lossOf(best: number, mine: number) {
  if (isWin(best) && !isWin(mine)) return 1000;
  if (isLoss(mine) && !isLoss(best)) return 1000;
  if (isWin(best) || isLoss(best)) return 0;
  return Math.max(0, best - mine);
}

/** Grade the move with `path` just played from `fenBefore`, and explain why. */
export function reviewMove(fenBefore: string, path: number[], depth = COACH_DEPTH, ms = COACH_MS): MoveFeedback | null {
  const pos = parseFen(fenBefore);
  const played = findMove(pos, path);
  if (!played) return null;
  const mover = pos.turn;
  const moves = legalMoves(pos);
  const key = (m: Move) => m.path.join(',');
  const plays = notation(played);
  const seed = path.reduce((a, b) => a + b, 0);

  if (moves.length === 1) {
    return { notation: plays, path, quality: 'best', loss: 0, best: null, headline: 'Forced: it was the only legal move.', details: [] };
  }

  const scored = scoreMoves(pos, depth, ms);
  const best = scored[0];
  const mine = scored.find((s) => key(s.move) === key(played));
  if (!best || !mine) return null;
  const playedIsBest = key(best.move) === key(played);
  const loss = lossOf(best.score, mine.score);
  const q = quality(loss, playedIsBest);
  const details: string[] = [];
  const after = applyMove(pos, played);

  if (q === 'best' || q === 'good') {
    const why = explainMove(pos, played);
    if (why[0] !== 'keeps your position solid' && why[0] !== 'keeps all your pieces safe') details.push(`${plays} ${list(why)}.`);
  } else {
    // What does the opponent get now?
    const reply = longest(legalMoves(after).filter((m) => m.captures.length));
    if (reply) details.push(`It lets ${SHORT[other(mover)]} play ${notation(reply)}, taking ${reply.captures.length === 1 ? 'a piece' : `${reply.captures.length} pieces`}.`);
    else if (legalMoves(after).some((m) => m.crowned)) details.push(`It lets ${SHORT[other(mover)]} crown a king.`);
    else if (isLoss(mine.score)) details.push('It walks into a forced loss.');
    const bestWhy = explainMove(pos, best.move);
    if (isWin(best.score)) details.push(`${notation(best.move)} was the way to go: it leads to a forced win.`);
    else details.push(`Better was ${notation(best.move)}, which ${list(bestWhy)}.`);
  }
  // gentle reminder about the bridge in the opening
  const [b1, b2] = BRIDGE[mover];
  const cnt = countPieces(pos);
  if ((path[0] === b1 || path[0] === b2) && cnt.brass.men + cnt.iron.men >= 20 && q !== 'best') {
    details.push(`Tip: the men on ${b1} and ${b2} guard your king row. Try to keep them home in the opening.`);
  }

  const pool = HEADLINE[q];
  return {
    notation: plays,
    path,
    quality: q,
    loss: Math.round(loss),
    best: playedIsBest ? null : { notation: notation(best.move), path: best.move.path },
    headline: pool[seed % pool.length],
    details: details.slice(0, 3),
  };
}

/** Post-game review: grade one side's moves and return the turning points. */
export function reviewGame(moves: { fenBefore: string; path: number[]; ply: number }[], side: Side) {
  const mine = moves.filter((m) => parseFen(m.fenBefore).turn === side);
  const budget = Math.max(30, Math.floor(5000 / Math.max(1, mine.length)));
  // Quick pass to find the errors, then explain the worst ones properly.
  const quick = mine.map((m) => {
    const pos = parseFen(m.fenBefore);
    if (legalMoves(pos).length <= 1) return { ...m, loss: 0 };
    const scored = scoreMoves(pos, 6, budget);
    const best = scored[0]?.score ?? 0;
    const played = scored.find((s) => s.move.path.join(',') === m.path.join(','))?.score ?? best;
    return { ...m, loss: lossOf(best, played) };
  });
  const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } as Record<MoveQuality, number>;
  for (const q of quick) counts[quality(q.loss, q.loss === 0)]++;
  const accuracy = quick.length ? Math.round(((counts.best + counts.good) / quick.length) * 100) : 100;
  const worst = [...quick].sort((a, b) => b.loss - a.loss).filter((q) => q.loss > 70).slice(0, 3);
  const turningPoints = worst
    .map((w) => {
      const fb = reviewMove(w.fenBefore, w.path, 8, 400);
      return fb ? { ply: w.ply, moveNumber: Math.floor((w.ply + 1) / 2), fenBefore: w.fenBefore, ...fb } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.ply - b.ply);
  return { accuracy, counts, turningPoints, side, sideName: NAME[side] };
}
