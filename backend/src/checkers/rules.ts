/**
 * American checkers (English draughts) rules.
 *
 * This file is shared verbatim with the frontend (frontend/src/lib/checkers.ts) so the board can
 * show legal moves instantly, while the server stays the authority on every move.
 *
 * Board: the 32 playable squares, numbered 1–32 in the standard way: seen with Brass at the top,
 * row by row from the top-left. Brass (the Cog Crew) starts on 1–12 and moves first, down the
 * board; Iron (the Iron Legion) starts on 21–32 and moves up.
 *
 * Rules: men step diagonally forward; kings step diagonally either way (one square, no flying
 * kings). Captures are compulsory and a capturing piece must keep jumping while it can, but you
 * may choose which capture to make. A man that reaches the far row is crowned and its move ends.
 * You lose when you have no legal move (which includes having no pieces left).
 */

export type Side = 'brass' | 'iron';
export interface Piece {
  side: Side;
  king: boolean;
}
/** 32 entries; index = square number − 1. */
export type Board = (Piece | null)[];
export interface Position {
  board: Board;
  turn: Side;
}
export interface Move {
  /** Squares visited, starting square first (1–32). */
  path: number[];
  /** Squares of the pieces jumped, in order. */
  captures: number[];
  /** A man reached the far row with this move. */
  crowned: boolean;
}

export const START_FEN = 'B:B1,2,3,4,5,6,7,8,9,10,11,12:I21,22,23,24,25,26,27,28,29,30,31,32';

export const other = (s: Side): Side => (s === 'brass' ? 'iron' : 'brass');

/** Square number → [row, col] on the standard diagram (row 0 = Brass's back row, col 0 = left). */
export function rowCol(n: number): [number, number] {
  const i = n - 1;
  const r = Math.floor(i / 4);
  const c = (i % 4) * 2 + (r % 2 === 0 ? 1 : 0);
  return [r, c];
}

/** [row, col] → square number, or 0 when off the board or on a light square. */
export function squareAt(r: number, c: number): number {
  if (r < 0 || r > 7 || c < 0 || c > 7 || (r + c) % 2 === 0) return 0;
  return r * 4 + Math.floor(c / 2) + 1;
}

const FORWARD: Record<Side, number> = { brass: 1, iron: -1 };
const KING_ROW: Record<Side, number> = { brass: 7, iron: 0 };

/* ------------------------------------------------------------------ position strings */

/** Position string, e.g. "B:B1,2,K14:I21,22" (side to move, then each side's squares; K = king). */
export function toFen(pos: Position): string {
  const list = (side: Side) =>
    pos.board
      .map((p, i) => (p && p.side === side ? `${p.king ? 'K' : ''}${i + 1}` : null))
      .filter(Boolean)
      .join(',');
  return `${pos.turn === 'brass' ? 'B' : 'I'}:B${list('brass')}:I${list('iron')}`;
}

export function parseFen(fen: string): Position {
  const parts = fen.trim().split(':');
  if (parts.length !== 3) throw new Error('bad position string');
  const turn: Side = parts[0] === 'I' ? 'iron' : 'brass';
  const board: Board = Array.from({ length: 32 }, () => null);
  for (const part of parts.slice(1)) {
    const side: Side = part[0] === 'I' ? 'iron' : 'brass';
    const body = part.slice(1);
    if (!body) continue;
    for (const tok of body.split(',')) {
      const king = tok.startsWith('K');
      const n = Number(king ? tok.slice(1) : tok);
      if (!Number.isInteger(n) || n < 1 || n > 32) throw new Error('bad square in position string');
      board[n - 1] = { side, king };
    }
  }
  return { board, turn };
}

export function startPosition(): Position {
  return parseFen(START_FEN);
}

/* ------------------------------------------------------------------ move generation */

function jumpsFrom(board: Board, from: number, piece: Piece, path: number[], captured: number[], out: Move[]) {
  const [r, c] = rowCol(from);
  const dirs = piece.king ? [1, -1] : [FORWARD[piece.side]];
  for (const dr of dirs) {
    for (const dc of [-1, 1]) {
      const mid = squareAt(r + dr, c + dc);
      const land = squareAt(r + 2 * dr, c + 2 * dc);
      if (!mid || !land) continue;
      const victim = board[mid - 1];
      if (!victim || victim.side === piece.side || captured.includes(mid)) continue;
      if (board[land - 1] !== null) continue; // jumped pieces stay on the board until the move ends
      const nextPath = [...path, land];
      const nextCaptured = [...captured, mid];
      const crowned = !piece.king && rowCol(land)[0] === KING_ROW[piece.side];
      if (crowned) {
        out.push({ path: nextPath, captures: nextCaptured, crowned: true }); // crowning ends the move
        continue;
      }
      const before = out.length;
      jumpsFrom(board, land, piece, nextPath, nextCaptured, out);
      if (out.length === before) out.push({ path: nextPath, captures: nextCaptured, crowned: false });
    }
  }
}

/** Every complete capture sequence available to the piece on `from`. */
export function jumpsForSquare(pos: Position, from: number): Move[] {
  const piece = pos.board[from - 1];
  if (!piece) return [];
  const board = pos.board.slice();
  board[from - 1] = null; // the moving piece's own square counts as empty while it jumps
  const out: Move[] = [];
  jumpsFrom(board, from, piece, [from], [], out);
  return out;
}

export function legalMoves(pos: Position): Move[] {
  const jumps: Move[] = [];
  for (let n = 1; n <= 32; n++) {
    const p = pos.board[n - 1];
    if (p && p.side === pos.turn) jumps.push(...jumpsForSquare(pos, n));
  }
  if (jumps.length) return jumps; // captures are compulsory

  const steps: Move[] = [];
  for (let n = 1; n <= 32; n++) {
    const p = pos.board[n - 1];
    if (!p || p.side !== pos.turn) continue;
    const [r, c] = rowCol(n);
    const dirs = p.king ? [1, -1] : [FORWARD[p.side]];
    for (const dr of dirs) {
      for (const dc of [-1, 1]) {
        const to = squareAt(r + dr, c + dc);
        if (to && pos.board[to - 1] === null) {
          steps.push({ path: [n, to], captures: [], crowned: !p.king && rowCol(to)[0] === KING_ROW[p.side] });
        }
      }
    }
  }
  return steps;
}

export function applyMove(pos: Position, move: Move): Position {
  const board = pos.board.slice();
  const from = move.path[0];
  const to = move.path[move.path.length - 1];
  const piece = board[from - 1]!;
  board[from - 1] = null;
  for (const cap of move.captures) board[cap - 1] = null;
  board[to - 1] = { side: piece.side, king: piece.king || move.crowned };
  return { board, turn: other(pos.turn) };
}

/** Find the legal move with exactly this path, if any. */
export function findMove(pos: Position, path: number[]): Move | null {
  return legalMoves(pos).find((m) => m.path.length === path.length && m.path.every((s, i) => s === path[i])) ?? null;
}

export function notation(move: Move): string {
  return move.path.join(move.captures.length ? 'x' : '-');
}

/** Squares whose pieces must capture this turn (empty when no capture is available). */
export function forcedSquares(pos: Position): number[] {
  const out: number[] = [];
  for (let n = 1; n <= 32; n++) {
    const p = pos.board[n - 1];
    if (p && p.side === pos.turn && jumpsForSquare(pos, n).length) out.push(n);
  }
  return out;
}

export function countPieces(pos: Position) {
  const c = { brass: { men: 0, kings: 0 }, iron: { men: 0, kings: 0 } };
  for (const p of pos.board) if (p) c[p.side][p.king ? 'kings' : 'men']++;
  return c;
}

/* ------------------------------------------------------------------ draws */

/** A side with only kings shuffling for this many plies (40 moves each) is a draw. */
export const QUIET_PLY_LIMIT = 80;

/** Whether this move resets the forty-move count (a capture or a man moving). */
export function isProgressMove(pos: Position, move: Move): boolean {
  if (move.captures.length) return true;
  const piece = pos.board[move.path[0] - 1];
  return !!piece && !piece.king;
}
