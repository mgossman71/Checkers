import { parseFen, rowCol, squareAt, type Side } from '../../lib/checkers';

/** Edge length of one square in metres. */
export const S = 0.058;
/** Width of the frame around the 8×8 field. */
export const FRAME = 0.05;
/** Height of the frame top. */
export const FRAME_TOP = 0.028;
/** Height of the playing surface the pieces stand on. */
export const BOARD_TOP = 0.032;
export const HALF = 4 * S;
/** Height of one token. */
export const TOKEN_H = S * 0.2;

/** Whose side of the table the camera sits on. */
export type Orientation = Side;

/** Display cell (x: 0 left → 7 right, y: 0 far → 7 near) → world x/z centre. */
export function cellToXZ(x: number, y: number): [number, number] {
  return [(x - 3.5) * S, (y - 3.5) * S];
}

/** Square number (1–32) → display cell, as seen from `orientation`'s side of the table. */
export function squareToCell(n: number, orientation: Orientation): [number, number] {
  const [r, c] = rowCol(n);
  return orientation === 'brass' ? [7 - c, 7 - r] : [c, r];
}

export function squareToXZ(n: number, orientation: Orientation): [number, number] {
  const [x, y] = squareToCell(n, orientation);
  return cellToXZ(x, y);
}

/** Square under a world-space point on the board plane, or 0 if off the board / on a light square. */
export function xzToSquare(X: number, Z: number, orientation: Orientation): number {
  const x = Math.round(X / S + 3.5);
  const y = Math.round(Z / S + 3.5);
  if (x < 0 || x > 7 || y < 0 || y > 7) return 0;
  return orientation === 'brass' ? squareAt(7 - y, 7 - x) : squareAt(y, x);
}

export const SQUARES: number[] = Array.from({ length: 32 }, (_, i) => i + 1);

export interface PlacedPiece {
  id: number;
  side: Side;
  king: boolean;
  square: number;
}

export function piecesFromFen(fen: string): Omit<PlacedPiece, 'id'>[] {
  const pos = parseFen(fen);
  const out: Omit<PlacedPiece, 'id'>[] = [];
  pos.board.forEach((p, i) => {
    if (p) out.push({ side: p.side, king: p.king, square: i + 1 });
  });
  return out;
}

function dist(a: number, b: number) {
  const [ra, ca] = rowCol(a);
  const [rb, cb] = rowCol(b);
  return Math.abs(ra - rb) + Math.abs(ca - cb);
}

/**
 * Give each piece in the new position a stable id carried over from the previous position, so a
 * moved piece keeps its identity and can travel to its new square instead of popping.
 * `moved` (the path of the move just played, if known) pins the mover exactly.
 */
export function reconcile(prev: PlacedPiece[], nextRaw: Omit<PlacedPiece, 'id'>[], nextId: () => number, moved?: number[] | null): PlacedPiece[] {
  const remaining = [...prev];
  const result: (PlacedPiece | null)[] = nextRaw.map(() => null);
  const take = (i: number, j: number) => {
    result[i] = { ...nextRaw[i], id: remaining[j].id };
    remaining.splice(j, 1);
  };

  // 1. the piece that just moved (start square → end square)
  if (moved && moved.length >= 2) {
    const from = moved[0];
    const to = moved[moved.length - 1];
    const i = nextRaw.findIndex((n) => n.square === to);
    const j = remaining.findIndex((p) => p.square === from);
    if (i >= 0 && j >= 0 && remaining[j].side === nextRaw[i].side) take(i, j);
  }
  // 2. pieces that stayed put
  nextRaw.forEach((n, i) => {
    if (result[i]) return;
    const j = remaining.findIndex((p) => p.square === n.square && p.side === n.side);
    if (j >= 0) take(i, j);
  });
  // 3. anything else that moved: nearest piece of the same side
  nextRaw.forEach((n, i) => {
    if (result[i]) return;
    let best = -1;
    let bestD = Infinity;
    remaining.forEach((p, j) => {
      if (p.side === n.side && dist(p.square, n.square) < bestD) {
        best = j;
        bestD = dist(p.square, n.square);
      }
    });
    if (best >= 0 && bestD <= 6) take(i, best);
  });
  // 4. anything else is new (position jump, new game)
  return result.map((r, i) => r ?? { ...nextRaw[i], id: nextId() });
}

/** Pieces each side has lost so far (both start with 12). */
export function lostCounts(fen: string): Record<Side, { men: number; kings: number; total: number }> {
  const pos = parseFen(fen);
  const on = { brass: 0, iron: 0 };
  for (const p of pos.board) if (p) on[p.side]++;
  return {
    brass: { men: 12 - on.brass, kings: 0, total: 12 - on.brass },
    iron: { men: 12 - on.iron, kings: 0, total: 12 - on.iron },
  };
}
