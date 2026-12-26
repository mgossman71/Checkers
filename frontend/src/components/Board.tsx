import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { applyMove, forcedSquares, legalMoves, parseFen, toFen, type Move, type Side } from '../lib/checkers';
import { sfx } from '../lib/sound';
import { FlatBoard } from './FlatBoard';
import { Cube, Grid } from './icons';

const Workshop = lazy(() => import('./board3d/Workshop'));

/** Coach highlight drawn as a ring around a square: gold = worth a look, red = in danger. */
export interface BoardMark {
  square: number;
  kind: 'focus' | 'threat';
}
/** An arrow along a move's path (hints and coach suggestions). */
export interface BoardArrow {
  path: number[];
  color: string;
}

export interface BoardProps {
  fen: string;
  /** Whose side of the board is nearest the viewer. */
  orientation: Side;
  /** The side the viewer may move (null = spectating / replay). */
  mySide?: Side | null;
  canMove?: boolean;
  /** Called with the full path of a legal move. Return false if it could not be sent. */
  onMove?: (path: number[]) => boolean;
  lastMove?: { path: number[]; captures: number[] } | null;
  hintPath?: number[] | null;
  /** Coach arrows drawn on the board. */
  arrows?: BoardArrow[];
  /** Coach rings around squares. */
  marks?: BoardMark[];
  sound?: boolean;
  /** Change to drop any half-entered move (e.g. after the server resynced the position). */
  resetKey?: number;
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  // Start small: the real width is measured right away, and a wide first guess could stretch
  // the page on a phone.
  const [w, setW] = useState(300);
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const ro = new ResizeObserver((entries) => setW(entries[0].contentRect.width));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return { ref, width: w };
}

const VIEW_KEY = 'clocktower:view';
function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
/** Phones: small touch screen, where the flat board's bigger squares are easier to tap. */
function isPhone() {
  try {
    return window.matchMedia('(max-width: 767px) and (pointer: coarse)').matches;
  } catch {
    return false;
  }
}
function initialView(): '3d' | '2d' {
  if (!webglAvailable()) return '2d';
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === '2d' || saved === '3d') return saved; // the player's own choice wins
  } catch {}
  return isPhone() ? '2d' : '3d';
}

const samePrefix = (path: number[], prefix: number[]) => prefix.every((s, i) => path[i] === s);

/**
 * The board. Owns move entry: click (or drag) a piece, then its landing square. Multi-jumps can be
 * entered hop by hop, or in one go by clicking the final square when only one route leads there.
 * Captures are compulsory, so when one is available only the capturing pieces can be picked.
 */
export function Board({ fen, orientation, mySide = null, canMove = false, onMove, lastMove = null, hintPath = null, arrows = [], marks = [], sound = true, resetKey = 0 }: BoardProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [view, setView] = useState<'3d' | '2d'>(initialView);
  const canUse3d = useMemo(webglAvailable, []);
  const pos = useMemo(() => parseFen(fen), [fen]);
  const active = canMove && !!mySide && pos.turn === mySide;
  const moves = useMemo<Move[]>(() => (active ? legalMoves(pos) : []), [pos, active]);
  const forced = useMemo(() => (active ? forcedSquares(pos) : []), [pos, active]);
  const [path, setPath] = useState<number[]>([]);
  const [nudge, setNudge] = useState(0);

  useEffect(() => setPath([]), [fen, resetKey, active]);

  const candidates = useMemo(() => (path.length ? moves.filter((m) => samePrefix(m.path, path)) : []), [moves, path]);
  const nextHops = useMemo(() => {
    const out: Record<number, boolean> = {};
    for (const m of candidates) if (m.path.length > path.length) out[m.path[path.length]] = m.captures.length > 0;
    return out;
  }, [candidates, path.length]);

  // While a multi-jump is half entered, show the jumper where it has got to and the pieces it has taken removed.
  const shownFen = useMemo(() => {
    if (path.length < 2 || !candidates.length) return fen;
    const m = candidates[0];
    const partial: Move = { path: path.slice(), captures: m.captures.slice(0, path.length - 1), crowned: false };
    const after = applyMove(pos, partial);
    return toFen({ ...after, turn: pos.turn });
  }, [fen, path, candidates, pos]);
  const shownLast = path.length >= 2 ? { path, captures: candidates[0]?.captures.slice(0, path.length - 1) ?? [] } : lastMove;

  function movable(sq: number) {
    return moves.some((m) => m.path[0] === sq);
  }

  // One move per position: a click can reach both the drag-release and the click handler (and
  // people double-click), so never send a second move from the same position.
  const sentFrom = useRef('');
  useEffect(() => {
    sentFrom.current = '';
  }, [resetKey]);

  function submit(m: Move) {
    if (sentFrom.current === fen) return;
    const ok = onMove ? onMove(m.path) : false;
    if (!ok) return;
    sentFrom.current = fen;
    if (sound) {
      if (m.crowned) sfx.crown();
      else if (m.captures.length) sfx.capture();
      else sfx.move();
    }
    setPath([]);
  }

  function select(sq: number) {
    setPath([sq]);
    if (sound) sfx.select();
  }

  function clickSquare(sq: number) {
    if (!active) return;
    if (!path.length) {
      if (movable(sq)) select(sq);
      else if (forced.length && pos.board[sq - 1]?.side === mySide) {
        setNudge((n) => n + 1); // a capture is compulsory: flash the pieces that must take
        if (sound) sfx.error();
      }
      return;
    }
    const end = path[path.length - 1];
    if (sq === end) {
      if (path.length === 1) setPath([]); // click the selected piece again to put it down
      return;
    }
    if (sq in nextHops) {
      const next = [...path, sq];
      const complete = candidates.find((m) => m.path.length === next.length && samePrefix(m.path, next));
      const longer = candidates.some((m) => m.path.length > next.length && samePrefix(m.path, next));
      if (complete && !longer) submit(complete);
      else {
        setPath(next);
        if (sound) sfx.capture();
      }
      return;
    }
    // shortcut: click the final square of a multi-jump when only one route ends there
    const ending = candidates.filter((m) => m.path[m.path.length - 1] === sq);
    if (ending.length === 1) return submit(ending[0]);
    if (path.length === 1) {
      if (movable(sq)) select(sq);
      else setPath([]);
    } else if (sound) sfx.error(); // mid-jump: the same piece must keep jumping
  }

  function dragStart(sq: number) {
    if (!active) return;
    if (!path.length || path.length === 1) {
      if (movable(sq)) {
        if (path[0] !== sq) select(sq);
      } else clickSquare(sq);
    }
  }

  function drop(from: number, to: number) {
    if (!active) return;
    const p = path.length ? path : [from];
    if (p[p.length - 1] !== from && p[0] !== from) return;
    if (!path.length) setPath(p);
    // reuse the click logic with the chosen landing square
    const cand = moves.filter((m) => samePrefix(m.path, p));
    const hops = new Set(cand.filter((m) => m.path.length > p.length).map((m) => m.path[p.length]));
    if (hops.has(to)) {
      const next = [...p, to];
      const complete = cand.find((m) => m.path.length === next.length && samePrefix(m.path, next));
      const longer = cand.some((m) => m.path.length > next.length && samePrefix(m.path, next));
      if (complete && !longer) submit(complete);
      else setPath(next);
      return;
    }
    const ending = cand.filter((m) => m.path[m.path.length - 1] === to);
    if (ending.length === 1) submit(ending[0]);
  }

  function toggleView() {
    const v = view === '3d' ? '2d' : '3d';
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }

  const allArrows = useMemo(() => (hintPath && hintPath.length > 1 ? [...arrows, { path: hintPath, color: '#7fe0c4' }] : arrows), [arrows, hintPath]);
  // while a move is being entered the coach overlays would only get in the way
  const shownArrows = path.length > 1 ? [] : allArrows;
  const shownMarks = path.length > 1 ? [] : marks;

  const height3d = Math.round(Math.min(Math.max(width * 0.74, 320), 680));
  const shownForced = path.length ? [] : forced;

  return (
    <div ref={ref} className="relative w-full">
      {canUse3d && view === '2d' && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={toggleView} className="view-toggle" title="Switch to the 3D workbench">
            <Cube width={13} height={13} /> 3D workbench
          </button>
        </div>
      )}
      {view === '3d' ? (
        <div className="bench-stage" style={{ height: height3d }}>
          <Suspense
            fallback={
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted">
                <div className="h-9 w-9 rounded-full border-2 border-gold/30 border-t-gold animate-spin" />
                <div className="font-display text-sm uppercase tracking-[0.18em]">Winding the mechanism…</div>
              </div>
            }
          >
            <Workshop
              height={height3d}
              fen={shownFen}
              orientation={orientation}
              canMove={active}
              turn={pos.turn}
              selectedPath={path}
              nextHops={nextHops}
              forced={shownForced}
              lastMove={shownLast}
              arrows={shownArrows}
              marks={shownMarks}
              onSquareClick={clickSquare}
              onDragStart={dragStart}
              onDrop={drop}
            />
          </Suspense>
        </div>
      ) : (
        <FlatBoard
          width={width}
          fen={shownFen}
          orientation={orientation}
          movable={active ? moves.map((m) => m.path[0]) : []}
          selectedPath={path}
          nextHops={nextHops}
          forced={shownForced}
          nudge={nudge}
          lastMove={shownLast}
          arrows={shownArrows}
          marks={shownMarks}
          onSquareClick={clickSquare}
          onDrop={drop}
          onDragStart={dragStart}
        />
      )}

      {canUse3d && view === '3d' && (
        <button type="button" onClick={toggleView} className="view-toggle absolute right-2 top-2 z-10" title="Switch to a flat, top-down board">
          <Grid width={13} height={13} /> Flat view
        </button>
      )}
    </div>
  );
}
