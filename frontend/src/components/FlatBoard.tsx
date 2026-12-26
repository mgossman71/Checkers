import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { squareAt, type Side } from '../lib/checkers';
import { piecesFromFen, reconcile, squareToCell, type PlacedPiece } from './board3d/geometry';
import { CogToken } from './icons';

interface Props {
  width: number;
  fen: string;
  orientation: Side;
  movable: number[];
  selectedPath: number[];
  nextHops: Record<number, boolean>;
  forced: number[];
  nudge: number;
  lastMove: { path: number[]; captures: number[] } | null;
  arrows: { path: number[]; color: string }[];
  marks?: { square: number; kind: 'focus' | 'threat' }[];
  onSquareClick: (sq: number) => void;
  onDragStart: (sq: number) => void;
  onDrop: (from: number, to: number) => void;
}

const HOP_MS = 260;

/** Top-down board in brass and walnut: the classic view, and the default on phones. */
export function FlatBoard(p: Props) {
  const FR = p.width < 300 ? 8 : p.width < 480 ? 12 : 20; // frame thickness
  const board = Math.max(160, Math.min(p.width - FR * 2, 640));
  const cell = board / 8;

  const idRef = useRef(0);
  const prevRef = useRef<PlacedPiece[]>([]);
  const prevSquares = useRef<Map<number, number>>(new Map());
  const [wrecks, setWrecks] = useState<{ key: number; side: Side; king: boolean; sq: number; delay: number }[]>([]);

  const pieces = useMemo(() => {
    const prev = prevRef.current;
    const next = reconcile(prev, piecesFromFen(p.fen), () => ++idRef.current, p.lastMove?.path);
    prevSquares.current = new Map(prev.map((x) => [x.id, x.square]));
    const ids = new Set(next.map((x) => x.id));
    const gone = prev.filter((x) => !ids.has(x.id));
    if (gone.length) {
      const add = gone.map((g) => {
        const ci = p.lastMove?.captures.indexOf(g.square) ?? -1;
        return { key: ++idRef.current, side: g.side, king: g.king, sq: g.square, delay: ci >= 0 ? (ci + 0.5) * HOP_MS : 0 };
      });
      queueMicrotask(() => setWrecks((w) => [...w, ...add]));
    }
    prevRef.current = next;
    return next;
  }, [p.fen]);

  useEffect(() => {
    if (!wrecks.length) return;
    const t = setTimeout(() => setWrecks([]), 1500);
    return () => clearTimeout(t);
  }, [wrecks.length]);

  const xy = (sq: number) => {
    const [x, y] = squareToCell(sq, p.orientation);
    return [x * cell, y * cell] as const;
  };

  // ---- drag ----
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: number; from: number; dx: number; dy: number; moved: boolean; sx: number; sy: number } | null>(null);
  const squareAtPoint = (clientX: number, clientY: number) => {
    const r = boardRef.current?.getBoundingClientRect();
    if (!r) return 0;
    const x = Math.floor((clientX - r.left) / cell);
    const y = Math.floor((clientY - r.top) / cell);
    if (x < 0 || x > 7 || y < 0 || y > 7) return 0;
    return p.orientation === 'brass' ? squareAt(7 - y, 7 - x) : squareAt(y, x);
  };

  const cells = useMemo(() => {
    const out: { x: number; y: number; sq: number }[] = [];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) out.push({ x, y, sq: (x + y) % 2 === 1 ? (p.orientation === 'brass' ? squareAt(7 - y, 7 - x) : squareAt(y, x)) : 0 });
    return out;
  }, [p.orientation]);

  const selected = p.selectedPath.length ? p.selectedPath[p.selectedPath.length - 1] : null;

  return (
    <div className="flat-board-frame mx-auto select-none" style={{ width: board + FR * 2, padding: FR }}>
      <div ref={boardRef} className="flat-board-inner" style={{ width: board, height: board }}>
        {cells.map(({ x, y, sq }) => {
          const dark = sq > 0;
          let overlay: string | null = null;
          if (dark && p.lastMove?.captures.includes(sq)) overlay = 'rgba(200,86,59,0.28)';
          if (dark && p.lastMove?.path.includes(sq)) overlay = 'rgba(255,184,77,0.32)';
          if (dark && p.selectedPath.includes(sq)) overlay = 'rgba(255,210,122,0.45)';
          return (
            <div
              key={`${x}${y}`}
              className={`absolute ${dark ? 'flat-sq-dark cursor-pointer' : 'flat-sq-light'}`}
              style={{ left: x * cell, top: y * cell, width: cell, height: cell, ...(dark ? { backgroundPosition: `${-x * 37}px ${-y * 53}px` } : { backgroundSize: `${board}px ${board}px`, backgroundPosition: `${-x * cell}px ${-y * cell}px` }) }}
              onClick={() => dark && p.onSquareClick(sq)}
            >
              {overlay && <div className="absolute inset-0" style={{ background: overlay }} />}
              {dark && (
                <span className="absolute left-[4%] top-[2%] font-display text-[9px] leading-none text-[#f0cf86]/45" style={{ fontSize: Math.max(8, cell * 0.16) }}>
                  {sq}
                </span>
              )}
              {dark && sq in p.nextHops && (
                <div className="absolute inset-0 grid place-items-center pointer-events-none">
                  {p.nextHops[sq] ? (
                    <div className="rounded-full forced-ring" style={{ width: cell * 0.86, height: cell * 0.86 }} />
                  ) : (
                    <div className="rounded-full bg-[#ffd27a]/75 shadow-[0_0_10px_rgba(255,210,122,0.8)]" style={{ width: cell * 0.26, height: cell * 0.26 }} />
                  )}
                </div>
              )}
            </div>
          );
        })}

        {(p.marks ?? []).map((m) => {
          const [x, y] = xy(m.square);
          const c = m.kind === 'focus' ? '240,200,110' : '230,70,40';
          return (
            <div
              key={`${m.kind}${m.square}`}
              className="absolute pointer-events-none z-[5] rounded-[3px]"
              style={{ left: x, top: y, width: cell, height: cell, boxShadow: `inset 0 0 0 ${Math.max(3, cell * 0.06)}px rgba(${c},0.95), inset 0 0 ${cell * 0.3}px rgba(${c},0.55)`, animation: 'coach-pulse 1.6s ease-in-out infinite' }}
            />
          );
        })}
        {p.arrows.map((a, i) => a.path.length > 1 && <HintArrow key={i} id={i} path={a.path} color={a.color} cell={cell} xy={xy} />)}

        {wrecks.map((w) => {
          const [x, y] = xy(w.sq);
          return (
            <div key={w.key} className="absolute pointer-events-none" style={{ left: x, top: y, width: cell, height: cell }}>
              <Vanish delay={w.delay}>
                <CogToken side={w.side} king={w.king} size={cell * 0.92} />
              </Vanish>
              <div className="absolute inset-[-20%] steam-pop opacity-0" style={{ animationDelay: `${w.delay}ms` }} />
            </div>
          );
        })}

        {pieces.map((pc) => (
          <FlatPiece
            key={pc.id}
            piece={pc}
            cell={cell}
            xy={xy}
            from={prevSquares.current.get(pc.id) ?? null}
            route={p.lastMove?.path ?? null}
            selected={selected === pc.square}
            forced={p.forced.includes(pc.square)}
            nudge={p.nudge}
            movable={p.movable.includes(pc.square)}
            drag={drag && drag.id === pc.id ? drag : null}
            onPointerDown={(e) => {
              if (!p.movable.includes(pc.square)) {
                p.onSquareClick(pc.square);
                return;
              }
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              setDrag({ id: pc.id, from: pc.square, dx: 0, dy: 0, moved: false, sx: e.clientX, sy: e.clientY });
              p.onDragStart(pc.square);
            }}
            onPointerMove={(e) => {
              if (!drag || drag.id !== pc.id) return;
              const dx = e.clientX - drag.sx;
              const dy = e.clientY - drag.sy;
              setDrag({ ...drag, dx, dy, moved: drag.moved || Math.hypot(dx, dy) > 6 });
            }}
            onPointerUp={(e) => {
              if (!drag || drag.id !== pc.id) return;
              const d = drag;
              setDrag(null);
              if (d.moved) {
                const to = squareAtPoint(e.clientX, e.clientY);
                if (to && to !== d.from) p.onDrop(d.from, to);
              }
            }}
          />
        ))}
      </div>
    </div>
  );
}

function Vanish({ delay, children }: { delay: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.animate(
      [
        { transform: 'scale(1) rotate(0deg)', opacity: 1 },
        { transform: 'scale(0.2) rotate(200deg) translateY(-30%)', opacity: 0 },
      ],
      { duration: 480, delay, easing: 'ease-in', fill: 'forwards' },
    );
  }, []);
  return (
    <div ref={ref} className="absolute inset-0 grid place-items-center">
      {children}
    </div>
  );
}

function FlatPiece({
  piece,
  cell,
  xy,
  from,
  route,
  selected,
  forced,
  nudge,
  movable,
  drag,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  piece: PlacedPiece;
  cell: number;
  xy: (sq: number) => readonly [number, number];
  from: number | null;
  route: number[] | null;
  selected: boolean;
  forced: boolean;
  nudge: number;
  movable: boolean;
  drag: { dx: number; dy: number; moved: boolean } | null;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [x, y] = xy(piece.square);
  const ringRef = useRef<HTMLDivElement>(null);

  // travel along the move's path, hop by hop
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || from == null || from === piece.square) return;
    let pts = [from, piece.square];
    if (route && route[route.length - 1] === piece.square) {
      const i = route.indexOf(from);
      if (i >= 0) pts = route.slice(i);
    }
    const frames = pts.map((sq) => {
      const [px, py] = xy(sq);
      return { transform: `translate(${px}px, ${py}px)` };
    });
    el.animate(frames, { duration: HOP_MS * (pts.length - 1), easing: 'ease-in-out' });
  }, [piece.square]);

  useEffect(() => {
    if (forced && nudge) ringRef.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 380, iterations: 2 });
  }, [nudge]);

  const lift = selected ? -cell * 0.06 : 0;
  const tx = x + (drag?.moved ? drag.dx : 0);
  const ty = y + (drag?.moved ? drag.dy : 0) + lift;
  return (
    <div
      ref={ref}
      className={`flat-piece grid place-items-center ${drag?.moved ? 'dragging' : ''} ${movable ? 'cursor-grab' : ''}`}
      style={{ width: cell, height: cell, transform: `translate(${tx}px, ${ty}px)`, transition: drag?.moved ? 'none' : 'transform 0.18s ease' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {forced && <div ref={ringRef} className="absolute rounded-full forced-ring pointer-events-none" style={{ width: cell * 0.88, height: cell * 0.88 }} />}
      <CogToken side={piece.side} king={piece.king} size={cell * 0.9} glow={selected} />
    </div>
  );
}

function HintArrow({ path, cell, xy, color, id }: { path: number[]; cell: number; xy: (sq: number) => readonly [number, number]; color: string; id: number }) {
  const pts = path.map((sq) => {
    const [x, y] = xy(sq);
    return [x + cell / 2, y + cell / 2];
  });
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const uid = useId().replace(/:/g, '');
  return (
    <svg className="absolute inset-0 pointer-events-none z-10" width={cell * 8} height={cell * 8}>
      <defs>
        <marker id={`arrow-head-${id}-${uid}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto">
          <path d="M0,0 L10,5 L0,10 Z" fill={color} />
        </marker>
      </defs>
      <path d={d} stroke={color} strokeOpacity="0.9" strokeWidth={cell * 0.14} fill="none" strokeLinecap="round" strokeLinejoin="round" markerEnd={`url(#arrow-head-${id}-${uid})`} />
    </svg>
  );
}
