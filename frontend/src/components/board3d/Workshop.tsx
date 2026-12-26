import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Environment, OrbitControls, Sparkles, Text, useGLTF, useTexture } from '@react-three/drei';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Side } from '../../lib/checkers';
import {
  BOARD_TOP,
  FRAME,
  FRAME_TOP,
  HALF,
  S,
  SQUARES,
  TOKEN_H,
  cellToXZ,
  lostCounts,
  piecesFromFen,
  reconcile,
  squareToXZ,
  xzToSquare,
  type Orientation,
  type PlacedPiece,
} from './geometry';
import { gearGeometry, getBrushedTexture, getGlowTexture, getPieceKit, getSteamTexture } from './pieces';

export interface WorkshopProps {
  /** Position to show (may be a preview while a multi-jump is being entered). */
  fen: string;
  orientation: Orientation;
  canMove: boolean;
  turn: Side;
  /** Squares of the move being entered so far (first = the selected piece). */
  selectedPath: number[];
  /** Where the selected piece may go next: square → is a capture. */
  nextHops: Record<number, boolean>;
  /** Pieces that must capture this turn. */
  forced: number[];
  lastMove: { path: number[]; captures: number[] } | null;
  arrows: { path: number[]; color: string }[];
  marks: { square: number; kind: 'focus' | 'threat' }[];
  onSquareClick: (sq: number) => void;
  onDragStart: (sq: number) => void;
  onDrop: (from: number, to: number) => void;
}

const BOARD_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
const HOP = 0.3; // seconds per square travelled

/* ------------------------------------------------------------------ textures */

function usePbr(name: string, repeat: [number, number], opts: { normal?: boolean; arm?: boolean; metal?: boolean } = {}) {
  const paths: Record<string, string> = { map: `/textures/${name}_Diffuse.jpg` };
  if (opts.normal !== false) paths.normalMap = `/textures/${name}_nor_gl.jpg`;
  if (opts.arm !== false) paths.roughnessMap = `/textures/${name}_arm.jpg`;
  if (opts.metal) paths.metalnessMap = `/textures/${name}_arm.jpg`;
  const tex = useTexture(paths) as Record<string, THREE.Texture>;
  useLayoutEffect(() => {
    for (const [k, t] of Object.entries(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.anisotropy = 8;
      t.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
    }
  }, [tex, repeat[0], repeat[1]]);
  return tex;
}

/* ------------------------------------------------------------------ workbench + board */

function Workbench() {
  const wood = usePbr('wood_table_worn', [2.4, 1.5]);
  const leather = usePbr('brown_leather', [1.6, 1.4]);
  const W = 0.86;
  const D = 0.74;
  return (
    <group>
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <boxGeometry args={[3.2, 0.08, 2.2]} />
        <meshStandardMaterial {...wood} color="#8a6a4e" roughness={0.85} />
      </mesh>
      {/* leather blotter the board sits on */}
      <mesh position={[0, 0.0012, 0]} receiveShadow>
        <boxGeometry args={[W, 0.0024, D]} />
        <meshStandardMaterial {...leather} color="#5a3422" roughness={0.75} />
      </mesh>
    </group>
  );
}

function CornerGear({ position, dir }: { position: [number, number, number]; dir: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => gearGeometry(10, FRAME * 0.42, FRAME * 0.34, 0.005, { hole: FRAME * 0.1 }), []);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#e0b25a', metalness: 1, roughness: 0.25, clearcoat: 0.6 }), []);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.35 * dir;
  });
  return <mesh ref={ref} geometry={geo} material={mat} position={position} castShadow />;
}

function BoardBody({ orientation }: { orientation: Orientation }) {
  const walnut = usePbr('smoked_walnut_veneer', [0.2, 0.2], { normal: true });
  const brushed = useMemo(() => getBrushedTexture(), []);

  const mats = useMemo(() => {
    // per-square variants so every walnut inlay shows its own patch of grain
    const dark = [0, 1, 2, 3].map((i) => {
      const map = walnut.map.clone();
      map.offset.set((i * 0.37) % 1, (i * 0.61) % 1);
      map.rotation = i % 2 ? Math.PI / 2 : 0;
      map.needsUpdate = true;
      return new THREE.MeshPhysicalMaterial({
        map,
        normalMap: walnut.normalMap,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughnessMap: walnut.roughnessMap,
        color: '#8a5a3a',
        roughness: 0.55,
        clearcoat: 0.45,
        clearcoatRoughness: 0.35,
      });
    });
    const light = [0, 1].map((i) => {
      const rm = brushed.clone();
      rm.repeat.set(0.35, 0.35);
      rm.rotation = i ? Math.PI / 2 : 0;
      rm.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ color: '#a97d38', metalness: 0.9, roughness: 0.62, roughnessMap: rm });
    });
    const bandRm = brushed.clone();
    bandRm.repeat.set(3, 0.2);
    bandRm.needsUpdate = true;
    const gunmetal = new THREE.MeshPhysicalMaterial({ color: '#3a4047', metalness: 0.9, roughness: 0.42, roughnessMap: bandRm, clearcoat: 0.3, clearcoatRoughness: 0.4 });
    const frameBrass = new THREE.MeshPhysicalMaterial({ color: '#d4a24c', metalness: 1, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    const rivet = new THREE.MeshStandardMaterial({ color: '#f0cf86', metalness: 1, roughness: 0.25 });
    return { dark, light, frameBrass, rivet, gunmetal };
  }, [walnut, brushed]);

  const outer = 8 * S + 2 * FRAME;
  const band = FRAME * 0.55; // riveted iron band just inside the brass molding
  const rivets = useMemo(() => {
    const out: [number, number][] = [];
    const n = 14;
    const e = outer / 2 - FRAME * 0.2;
    for (let i = 0; i <= n; i++) {
      const t = -e + (2 * e * i) / n;
      out.push([t, -e], [t, e]);
      if (i > 0 && i < n) out.push([-e, t], [e, t]);
    }
    return out;
  }, [outer]);

  const cells = useMemo(() => {
    const out: { x: number; y: number; dark: boolean }[] = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out.push({ x, y, dark: (x + y) % 2 === 1 });
    return out;
  }, []);

  return (
    <group>
      {/* brass molding */}
      <mesh position={[0, FRAME_TOP / 2, 0]} material={mats.frameBrass} castShadow receiveShadow>
        <boxGeometry args={[outer, FRAME_TOP, outer]} />
      </mesh>
      {/* riveted iron band */}
      {[
        [0, -(4 * S + band / 2), 8 * S + 2 * band, band],
        [0, 4 * S + band / 2, 8 * S + 2 * band, band],
        [-(4 * S + band / 2), 0, band, 8 * S],
        [4 * S + band / 2, 0, band, 8 * S],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, FRAME_TOP + 0.0008, z]} material={mats.gunmetal} receiveShadow>
          <boxGeometry args={[w, 0.0016, d]} />
        </mesh>
      ))}
      {rivets.map(([x, z], i) => (
        <mesh key={i} position={[x, FRAME_TOP, z]} material={mats.rivet} castShadow>
          <sphereGeometry args={[0.0034, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      ))}
      {/* the field: walnut playing squares, brushed brass plates between them */}
      {cells.map(({ x, y, dark }, i) => {
        const [wx, wz] = cellToXZ(x, y);
        const mat = dark ? mats.dark[(i * 7) % 4] : mats.light[i % 2];
        return (
          <mesh key={i} position={[wx, BOARD_TOP - 0.002, wz]} material={mat} receiveShadow>
            <boxGeometry args={[S * 0.994, 0.004, S * 0.994]} />
          </mesh>
        );
      })}
      {/* engraved square numbers, for following the notation */}
      {SQUARES.map((n) => {
        const [x, z] = squareToXZ(n, orientation);
        return (
          <Text
            key={n}
            font="/fonts/Cinzel.ttf"
            fontSize={0.0085}
            color="#e8c47c"
            fillOpacity={0.5}
            position={[x - S * 0.36, BOARD_TOP + 0.0004, z - S * 0.36]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="left"
            anchorY="top"
          >
            {String(n)}
          </Text>
        );
      })}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => <CornerGear key={`${sx}${sz}`} position={[sx * (outer / 2 - FRAME / 2), FRAME_TOP, sz * (outer / 2 - FRAME / 2)]} dir={sx * sz} />),
      )}
    </group>
  );
}

/* ------------------------------------------------------------------ pieces */

interface DragState {
  id: number;
  from: number;
  point: THREE.Vector3;
  moved: boolean;
  startX: number;
  startY: number;
}

function TokenMeshes({ side }: { side: Side }) {
  const kit = getPieceKit();
  const t = kit.tokens[side];
  const m = kit.mats[side];
  return (
    <>
      <mesh geometry={t.body} material={m.body} castShadow receiveShadow />
      <mesh geometry={t.inset} material={m.inset} receiveShadow />
      <mesh geometry={t.trim} material={m.trim} castShadow />
    </>
  );
}

function KingTop({ side, dropIn }: { side: Side; dropIn: boolean }) {
  const kit = getPieceKit();
  const top = useRef<THREE.Group>(null);
  const crown = useRef<THREE.Group>(null);
  const drop = useRef(1);
  // When a man is crowned, the second token falls onto it. (Started from an effect: the crown can
  // be mounted a render before we learn it was just earned.)
  useLayoutEffect(() => {
    if (!dropIn) return;
    drop.current = 0;
    if (top.current) top.current.position.y = TOKEN_H + 0.14;
  }, [dropIn]);
  useFrame((_, dt) => {
    if (crown.current) crown.current.rotation.y += dt * 0.7;
    if (top.current && drop.current < 1) {
      drop.current = Math.min(1, drop.current + dt / 0.55);
      const t = drop.current;
      // fall, then a small bounce
      const e = t < 0.7 ? (t / 0.7) ** 2 : 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.08;
      top.current.position.y = TOKEN_H + (1 - e) * 0.14;
      top.current.rotation.y = (1 - t) * 2.5;
    }
  });
  return (
    <group ref={top} position={[0, TOKEN_H, 0]}>
      <TokenMeshes side={side} />
      <group ref={crown} position={[0, TOKEN_H * 1.32, 0]}>
        <mesh geometry={kit.crown} material={kit.mats[side].crown} castShadow />
        <mesh geometry={kit.gem} material={kit.mats[side].gem} />
      </group>
    </group>
  );
}

function Piece({
  piece,
  orientation,
  route,
  jump,
  dragRef,
  interactive,
  selected,
  onPointerDown,
  onHover,
}: {
  piece: PlacedPiece;
  orientation: Orientation;
  route: number[] | null;
  jump: boolean;
  dragRef: React.MutableRefObject<DragState | null>;
  interactive: boolean;
  selected: boolean;
  onPointerDown: (e: ThreeEvent<PointerEvent>, p: PlacedPiece) => void;
  onHover: (on: boolean) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const [tx, tz] = squareToXZ(piece.square, orientation);
  const anim = useRef<{ pts: [number, number][]; t: number; jump: boolean } | null>(null);
  const target = useRef({ x: tx, z: tz });
  const wasKing = useRef(piece.king);
  const [crownDrop, setCrownDrop] = useState(false);

  useEffect(() => {
    if (piece.king && !wasKing.current) setCrownDrop(true);
    wasKing.current = piece.king;
  }, [piece.king]);

  useEffect(() => {
    const g = group.current;
    if (!g) return;
    if (target.current.x !== tx || target.current.z !== tz) {
      const start: [number, number] = [g.position.x, g.position.z];
      const dragged = dragRef.current?.id === piece.id && dragRef.current.moved;
      const pts: [number, number][] =
        !dragged && route && route.length > 1 ? [start, ...route.slice(1).map((sq) => squareToXZ(sq, orientation))] : [start, [tx, tz]];
      anim.current = { pts, t: 0, jump: !dragged && jump };
      target.current = { x: tx, z: tz };
    }
  }, [tx, tz]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const drag = dragRef.current;
    if (drag && drag.id === piece.id && drag.moved) {
      g.position.lerp(new THREE.Vector3(drag.point.x, BOARD_TOP + 0.035, drag.point.z), Math.min(1, dt * 25));
      return;
    }
    const a = anim.current;
    if (a) {
      const segs = a.pts.length - 1;
      a.t = Math.min(1, a.t + dt / (HOP * segs));
      const s = Math.min(segs - 1, Math.floor(a.t * segs));
      const u = a.t * segs - s;
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const [x0, z0] = a.pts[s];
      const [x1, z1] = a.pts[s + 1];
      g.position.x = x0 + (x1 - x0) * e;
      g.position.z = z0 + (z1 - z0) * e;
      g.position.y = BOARD_TOP + Math.sin(Math.PI * u) * (a.jump ? 0.05 : 0.022);
      if (a.t >= 1) anim.current = null;
      return;
    }
    g.position.x = target.current.x;
    g.position.z = target.current.z;
    const restY = BOARD_TOP + (selected ? 0.012 : 0);
    g.position.y += (restY - g.position.y) * Math.min(1, dt * 14);
  });

  return (
    <group
      ref={group}
      position={[tx, BOARD_TOP, tz]}
      onPointerDown={(e) => onPointerDown(e, piece)}
      onClick={(e) => e.stopPropagation()}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (interactive) onHover(true);
      }}
      onPointerOut={() => onHover(false)}
    >
      <TokenMeshes side={piece.side} />
      {piece.king && <KingTop side={piece.side} dropIn={crownDrop} />}
    </group>
  );
}

/** A captured piece: tips over, spins away and is gone in a puff of steam. */
function Wreck({ piece, at, delay, onDone }: { piece: PlacedPiece; at: [number, number]; delay: number; onDone: () => void }) {
  const g = useRef<THREE.Group>(null);
  const t = useRef(-delay);
  useFrame((_, dt) => {
    t.current += dt;
    const k = Math.max(0, t.current) / 0.5;
    if (g.current) {
      const s = Math.max(0.001, 1 - k);
      g.current.scale.setScalar(s);
      g.current.position.y = BOARD_TOP + k * 0.04;
      g.current.rotation.y = k * 4;
      g.current.rotation.z = k * 0.8;
    }
    if (k >= 1) onDone();
  });
  return (
    <group ref={g} position={[at[0], BOARD_TOP, at[1]]}>
      <TokenMeshes side={piece.side} />
      {piece.king && <KingTop side={piece.side} dropIn={false} />}
    </group>
  );
}

/** A burst of steam puffs (captures, and the mechanism's vent). */
function SteamPuffs({ position, delay = 0, count = 10, spread = 0.03, rise = 0.12, life = 1.1, size = 0.05, loop = false }: {
  position: [number, number, number];
  delay?: number;
  count?: number;
  spread?: number;
  rise?: number;
  life?: number;
  size?: number;
  loop?: boolean;
}) {
  const tex = useMemo(getSteamTexture, []);
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const seeds = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2 + Math.random() * 0.6, v: 0.6 + Math.random() * 0.6, d: Math.random() * (loop ? life : 0.18) })),
    [count, life, loop],
  );
  const t = useRef(-delay);
  useFrame((_, dt) => {
    t.current += dt;
    seeds.forEach((sd, i) => {
      const sp = sprites.current[i];
      if (!sp) return;
      let local = t.current - sd.d;
      if (loop) local = ((local % life) + life) % life;
      const k = local / life;
      if (k < 0 || k > 1) {
        sp.visible = false;
        return;
      }
      sp.visible = true;
      const r = spread * (0.3 + k * 1.4) * sd.v;
      sp.position.set(Math.cos(sd.a) * r, rise * k * sd.v, Math.sin(sd.a) * r);
      const s = size * (0.4 + k * 1.3);
      sp.scale.set(s, s, 1);
      (sp.material as THREE.SpriteMaterial).opacity = (1 - k) * (k < 0.1 ? k * 10 : 1) * 0.55;
    });
  });
  return (
    <group position={position}>
      {seeds.map((_, i) => (
        <sprite key={i} ref={(el) => (sprites.current[i] = el)} visible={false} raycast={() => null}>
          <spriteMaterial map={tex} color="#efe6d6" transparent depthWrite={false} opacity={0} fog />
        </sprite>
      ))}
    </group>
  );
}

/** Captured pieces stacked beside the board, as checkers players do. */
function Graveyard({ fen, orientation }: { fen: string; orientation: Orientation }) {
  const lost = useMemo(() => lostCounts(fen), [fen]);
  const me: Side = orientation;
  const opp: Side = me === 'brass' ? 'iron' : 'brass';
  const stacks = (count: number, side: Side, right: boolean) => {
    const out: JSX.Element[] = [];
    const x0 = (right ? 1 : -1) * (HALF + FRAME + 0.05);
    for (let i = 0; i < count; i++) {
      const col = Math.floor(i / 6);
      const lvl = i % 6;
      const x = x0 + (right ? 1 : -1) * col * 0.058;
      const z = right ? 0.02 : -0.14;
      out.push(
        <group key={`${side}${i}`} position={[x, 0.0025 + lvl * TOKEN_H * 1.02, z]} rotation={[0, i * 0.7, 0]}>
          <TokenMeshes side={side} />
        </group>,
      );
    }
    return out;
  };
  // pieces I captured stack at my right hand; pieces I lost sit across on my left
  return (
    <group>
      {stacks(lost[opp].total, opp, true)}
      {stacks(lost[me].total, me, false)}
    </group>
  );
}

/* ------------------------------------------------------------------ highlights */

function Pulse({ color, inner, outer, y, speed = 3.2, phase = 0 }: { color: string; inner: number; outer: number; y: number; speed?: number; phase?: number }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.opacity = 0.55 + Math.sin(clock.elapsedTime * speed + phase) * 0.35;
  });
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={3}>
      <ringGeometry args={[inner, outer, 48]} />
      <meshBasicMaterial ref={mat} color={color} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function PathArrow({ path, orientation, color }: { path: number[]; orientation: Orientation; color: string }) {
  const geom = useMemo(() => {
    const shapes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < path.length - 1; i++) {
      const [x1, z1] = squareToXZ(path[i], orientation);
      const [x2, z2] = squareToXZ(path[i + 1], orientation);
      const len = Math.hypot(x2 - x1, z2 - z1);
      const last = i === path.length - 2;
      const shaftW = S * 0.2;
      const headW = S * 0.5;
      const headL = last ? S * 0.38 : 0;
      const start = i === 0 ? S * 0.2 : 0;
      const shaftEnd = Math.max(start, len - headL - (last ? S * 0.05 : 0));
      const shape = new THREE.Shape();
      shape.moveTo(start, -shaftW / 2);
      shape.lineTo(shaftEnd, -shaftW / 2);
      if (last) {
        shape.lineTo(shaftEnd, -headW / 2);
        shape.lineTo(len - S * 0.05, 0);
        shape.lineTo(shaftEnd, headW / 2);
      }
      shape.lineTo(shaftEnd, shaftW / 2);
      shape.lineTo(start, shaftW / 2);
      shape.closePath();
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(Math.PI / 2);
      g.rotateY(-Math.atan2(z2 - z1, x2 - x1));
      g.translate(x1, 0, z1);
      shapes.push(g);
    }
    return shapes;
  }, [path.join(','), orientation]);
  useEffect(() => () => geom.forEach((g) => g.dispose()), [geom]);
  return (
    <group position={[0, BOARD_TOP + 0.0014, 0]}>
      {geom.map((g, i) => (
        <mesh key={i} geometry={g} raycast={() => null} renderOrder={2}>
          <meshBasicMaterial color={new THREE.Color(color.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)'))} transparent opacity={Number(/rgba\([^)]*,\s*([\d.]+)\)/.exec(color)?.[1] ?? 0.78)} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/** Pulsing ring around a piece: gold = worth a look (coach), red = in danger. */
function CoachRing({ square, kind, orientation }: { square: number; kind: 'focus' | 'threat'; orientation: Orientation }) {
  const [x, z] = squareToXZ(square, orientation);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const t = (Math.sin(clock.elapsedTime * 3.2 + square * 0.7) + 1) / 2;
    if (ring.current) ring.current.opacity = 0.65 + t * 0.35;
    if (glow.current) glow.current.opacity = 0.16 + t * 0.2;
  });
  const color = kind === 'focus' ? '#ffd27a' : '#ff4a2a';
  return (
    <group position={[x, BOARD_TOP + 0.0016, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh raycast={() => null} renderOrder={1}>
        <planeGeometry args={[S * 0.98, S * 0.98]} />
        <meshBasicMaterial ref={glow} color={color} transparent opacity={0.2} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh raycast={() => null} renderOrder={3}>
        <ringGeometry args={[S * 0.47, S * 0.56, 48]} />
        <meshBasicMaterial ref={ring} color={color} transparent opacity={0.9} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function SquareMarks(props: {
  orientation: Orientation;
  selectedPath: number[];
  nextHops: Record<number, boolean>;
  forced: number[];
  lastMove: { path: number[]; captures: number[] } | null;
  onSquare: (sq: number) => void;
}) {
  const { orientation, selectedPath, nextHops, forced, lastMove, onSquare } = props;
  const y = BOARD_TOP + 0.0006;
  return (
    <group>
      {SQUARES.map((sq) => {
        const [x, z] = squareToXZ(sq, orientation);
        let color = '#000';
        let opacity = 0;
        if (lastMove?.captures.includes(sq)) {
          color = '#c8563b';
          opacity = 0.22;
        }
        if (lastMove?.path.includes(sq)) {
          color = '#ffb84d';
          opacity = 0.26;
        }
        if (selectedPath.includes(sq)) {
          color = '#ffd27a';
          opacity = 0.42;
        }
        return (
          <mesh
            key={sq}
            position={[x, y, z]}
            rotation={[-Math.PI / 2, 0, 0]}
            userData={{ square: sq }}
            onClick={(e) => {
              e.stopPropagation();
              onSquare(sq);
            }}
          >
            <planeGeometry args={[S, S]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
          </mesh>
        );
      })}
      {Object.entries(nextHops).map(([sq, capture]) => {
        const [x, z] = squareToXZ(Number(sq), orientation);
        return (
          <group key={`h${sq}`} position={[x, 0, z]}>
            {capture ? (
              <Pulse color="#ff8a4a" inner={S * 0.36} outer={S * 0.46} y={y + 0.0003} speed={5} />
            ) : (
              <mesh position={[0, y + 0.0003, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
                <circleGeometry args={[S * 0.13, 32]} />
                <meshBasicMaterial color="#ffd27a" transparent opacity={0.75} depthWrite={false} toneMapped={false} />
              </mesh>
            )}
          </group>
        );
      })}
      {selectedPath.length === 0 &&
        forced.map((sq) => {
          const [x, z] = squareToXZ(sq, orientation);
          return (
            <group key={`f${sq}`} position={[x, 0, z]}>
              <Pulse color="#ff6a30" inner={S * 0.45} outer={S * 0.5} y={y + 0.0004} phase={sq} />
            </group>
          );
        })}
    </group>
  );
}

/* ------------------------------------------------------------------ the mechanism */

interface Gear3D {
  teeth: number;
  x: number;
  y: number;
  r: number;
  phase: number;
  dir: 1 | -1;
}

function gearChain(module: number, first: { teeth: number; x: number; y: number }, links: { teeth: number; angle: number }[]): Gear3D[] {
  const out: Gear3D[] = [{ ...first, r: (module * first.teeth) / 2, phase: 0, dir: 1 }];
  let prev = out[0];
  for (const l of links) {
    const r = (module * l.teeth) / 2;
    const th = (l.angle * Math.PI) / 180;
    const stepP = (Math.PI * 2) / prev.teeth;
    const stepN = (Math.PI * 2) / l.teeth;
    const fracP = ((((th - prev.phase) % stepP) + stepP) % stepP) / stepP;
    const g: Gear3D = {
      teeth: l.teeth,
      x: prev.x + Math.cos(th) * (prev.r + r),
      y: prev.y + Math.sin(th) * (prev.r + r),
      r,
      phase: th + Math.PI + fracP * stepN - 0.5 * stepN,
      dir: (prev.dir * -1) as 1 | -1,
    };
    out.push(g);
    prev = g;
  }
  return out;
}

/** Gear trains set into a slot at the back of the workbench, turning steadily. */
function Mechanism() {
  const plate = usePbr('metal_plate', [4, 0.4], { metal: true });
  const M = 0.0105;
  const gears = useMemo(
    () => [
      ...gearChain(M, { teeth: 34, x: -0.36, y: -0.06 }, [{ teeth: 14, angle: 28 }, { teeth: 22, angle: -8 }]),
      ...gearChain(M, { teeth: 28, x: 0.42, y: -0.04 }, [{ teeth: 12, angle: 150 }]),
    ],
    [],
  );
  const mats = useMemo(
    () => ({
      brass: new THREE.MeshPhysicalMaterial({ color: '#c8963f', metalness: 1, roughness: 0.33, clearcoat: 0.4 }),
      iron: new THREE.MeshPhysicalMaterial({ color: '#6a737d', metalness: 0.95, roughness: 0.3, clearcoat: 0.3 }),
      axle: new THREE.MeshStandardMaterial({ color: '#d9dee3', metalness: 1, roughness: 0.2 }),
    }),
    [],
  );
  const geos = useMemo(
    () =>
      gears.map((g) => {
        const rOuter = g.r + M * 0.85;
        const rRoot = g.r - M * 1.0;
        const big = g.teeth >= 20;
        return gearGeometry(g.teeth, rOuter, rRoot, 0.014, big ? { spokes: 6, rim: M * 2.2, hub: rRoot * 0.28, spokeWidth: M * 1.3, hole: M * 0.6, curve: 10 } : { hole: M * 0.7 });
      }),
    [gears],
  );
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    const t0 = gears[0].teeth;
    gears.forEach((g, i) => {
      const r = refs.current[i];
      if (r) r.rotation.z += dt * 0.18 * (t0 / g.teeth) * g.dir * (i >= 3 ? -1.2 : 1);
    });
  });
  return (
    <group position={[0, 0, -0.52]}>
      {/* the iron slot cover the gears rise out of */}
      <mesh position={[0, 0.006, 0.02]} receiveShadow castShadow>
        <boxGeometry args={[1.5, 0.012, 0.1]} />
        <meshStandardMaterial {...plate} color="#5d646c" metalness={0.9} roughness={0.5} />
      </mesh>
      {gears.map((g, i) => (
        <group key={i} position={[g.x, g.y, (i % 2) * 0.004]}>
          <group ref={(el) => (refs.current[i] = el)} rotation={[0, 0, g.phase]}>
            <mesh geometry={geos[i]} material={g.teeth >= 20 ? mats.brass : mats.iron} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow />
          </group>
          <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]} material={mats.axle}>
            <cylinderGeometry args={[M * 0.55, M * 0.55, 0.03, 16]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** A copper steam pipe with a pressure gauge whose needle trembles, and a vent that puffs. */
function SteamWorks() {
  const copper = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#c9774a', metalness: 1, roughness: 0.32, clearcoat: 0.3 }), []);
  const brass = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#d4a24c', metalness: 1, roughness: 0.28, clearcoat: 0.5 }), []);
  const tube = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-0.95, 0.018, -0.62),
        new THREE.Vector3(-0.62, 0.018, -0.62),
        new THREE.Vector3(-0.5, 0.018, -0.5),
        new THREE.Vector3(-0.5, 0.06, -0.45),
        new THREE.Vector3(-0.5, 0.1, -0.44),
      ],
      false,
      'catmullrom',
      0.2,
    );
    return new THREE.TubeGeometry(curve, 64, 0.011, 16, false);
  }, []);
  const face = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(128, 110, 10, 128, 128, 128);
    grd.addColorStop(0, '#fbf1d8');
    grd.addColorStop(1, '#d8c49a');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    g.translate(128, 128);
    g.strokeStyle = '#2a1a0a';
    for (let i = 0; i <= 40; i++) {
      const a = (-135 + (i * 270) / 40) * (Math.PI / 180);
      g.lineWidth = i % 5 === 0 ? 4 : 1.6;
      const r0 = i % 5 === 0 ? 84 : 92;
      g.beginPath();
      g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0);
      g.lineTo(Math.sin(a) * 104, -Math.cos(a) * 104);
      g.stroke();
    }
    g.strokeStyle = '#b8321a';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(0, 0, 98, (-90 + 75) * (Math.PI / 180), (-90 + 135) * (Math.PI / 180));
    g.stroke();
    g.fillStyle = '#2a1a0a';
    g.font = 'bold 22px Georgia';
    g.textAlign = 'center';
    g.fillText('PSI', 0, 52);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const needle = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (needle.current) needle.current.rotation.z = -(0.35 + Math.sin(t * 0.4) * 0.25 + Math.sin(t * 13) * 0.02 + Math.sin(t * 29) * 0.012);
  });
  return (
    <group>
      <mesh geometry={tube} material={copper} castShadow receiveShadow />
      {[
        [-0.62, 0.018, -0.62, 0],
        [-0.5, 0.05, -0.465, 1],
      ].map(([x, y, z, up], i) => (
        <mesh key={i} position={[x, y, z]} rotation={up ? [Math.PI / 2 - 0.4, 0, 0] : [0, Math.PI / 2, 0]} material={brass} castShadow>
          <torusGeometry args={[0.0125, 0.004, 10, 24]} />
        </mesh>
      ))}
      {/* pressure gauge on top of the riser, tilted toward the player */}
      <group position={[-0.5, 0.125, -0.44]} rotation={[-0.35, 0.35, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={brass} castShadow>
          <cylinderGeometry args={[0.04, 0.042, 0.018, 48]} />
        </mesh>
        <mesh position={[0, 0, 0.0092]}>
          <circleGeometry args={[0.034, 48]} />
          <meshStandardMaterial map={face} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.0102]} rotation={[0, 0, 0]}>
          <ringGeometry args={[0.033, 0.04, 48]} />
          <meshPhysicalMaterial color="#e8c071" metalness={1} roughness={0.2} clearcoat={1} />
        </mesh>
        <group ref={needle} position={[0, 0, 0.0105]}>
          <mesh position={[0, 0.013, 0]}>
            <boxGeometry args={[0.0022, 0.028, 0.0008]} />
            <meshStandardMaterial color="#1a0c06" />
          </mesh>
        </group>
        <mesh position={[0, 0, 0.011]}>
          <circleGeometry args={[0.0035, 16]} />
          <meshStandardMaterial color="#d4a24c" metalness={1} roughness={0.3} />
        </mesh>
        {/* glass */}
        <mesh position={[0, 0, 0.0112]}>
          <circleGeometry args={[0.034, 48]} />
          <meshPhysicalMaterial color="#ffffff" transparent opacity={0.12} roughness={0.05} metalness={0} clearcoat={1} depthWrite={false} />
        </mesh>
      </group>
      {/* little safety valve that lets off steam */}
      <mesh position={[-0.75, 0.034, -0.62]} material={brass} castShadow>
        <cylinderGeometry args={[0.006, 0.008, 0.03, 16]} />
      </mesh>
      <SteamPuffs position={[-0.75, 0.05, -0.62]} count={14} spread={0.02} rise={0.28} life={3.2} size={0.08} loop />
    </group>
  );
}

/* ------------------------------------------------------------------ props + light */

function FlameGlow({ size = 0.07, phase = 0 }: { size?: number; phase?: number }) {
  const ref = useRef<THREE.Sprite>(null);
  const tex = useMemo(getGlowTexture, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const f = 1 + Math.sin(t * 11.3) * 0.08 + Math.sin(t * 4.1) * 0.06;
    ref.current?.scale.set(size * f, size * f * 1.15, 1);
  });
  return (
    <sprite ref={ref} scale={[size, size, 1]} raycast={() => null}>
      <spriteMaterial map={tex} blending={THREE.AdditiveBlending} depthWrite={false} transparent toneMapped={false} fog={false} />
    </sprite>
  );
}

const WATCH_REST = { hour: 37.7, minute: 55.5, second: -48.1 }; // where the model's hands point, degrees from 12

function Props() {
  const watch = useGLTF('/models/vintage_pocket_watch/vintage_pocket_watch.gltf');
  const clock = useGLTF('/models/mantel_clock_01/mantel_clock_01.gltf');
  const lamp = useGLTF('/models/vintage_oil_lamp/vintage_oil_lamp.gltf');
  const glass = useGLTF('/models/magnifying_glass_01/magnifying_glass_01.gltf');
  const compass = useGLTF('/models/seadogs_compass/seadogs_compass.gltf');
  const oilcan = useGLTF('/models/small_oil_can_01/small_oil_can_01.gltf');

  const items = useMemo(() => {
    const prep = (o: THREE.Object3D) => {
      const c = o.clone(true);
      c.position.set(0, 0, 0);
      c.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });
      return c;
    };
    const w = prep(watch.scene);
    const hands = {
      hour: w.getObjectByName('vintage_pocket_watch_hour_hand'),
      minute: w.getObjectByName('vintage_pocket_watch_minute_hand'),
      second: w.getObjectByName('vintage_pocket_watch_second_hand'),
    };
    const l = prep(lamp.scene);
    l.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh && /flame/i.test(mesh.name)) {
        const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
        mat.emissive = new THREE.Color('#ffb04a');
        mat.emissiveIntensity = 3;
        mat.toneMapped = false;
        mesh.material = mat;
        mesh.castShadow = false;
      }
      if (mesh.isMesh && /glass/i.test(mesh.name)) mesh.castShadow = false;
    });
    return { watch: w, hands, clock: prep(clock.scene), lamp: l, glass: prep(glass.scene), compass: prep(compass.scene), oilcan: prep(oilcan.scene) };
  }, [watch, clock, lamp, glass, compass, oilcan]);

  const lampLight = useRef<THREE.PointLight>(null);
  useFrame(({ clock: c }) => {
    const t = c.elapsedTime;
    if (lampLight.current) lampLight.current.intensity = 0.55 + Math.sin(t * 7.7) * 0.05 + Math.sin(t * 17.1) * 0.04;
    // the pocket watch keeps real time
    const now = new Date();
    const s = now.getSeconds() + now.getMilliseconds() / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    const deg = Math.PI / 180;
    const { hour, minute, second } = items.hands;
    if (hour) hour.rotation.z = -(h * 30 - WATCH_REST.hour) * deg;
    if (minute) minute.rotation.z = -(m * 6 - WATCH_REST.minute) * deg;
    if (second) second.rotation.z = -(Math.floor(s) * 6 - WATCH_REST.second) * deg; // ticks once a second
  });

  return (
    <group>
      {/* open pocket watch lying face-up beside the board */}
      <primitive object={items.watch} position={[0.3, 0.0135, -0.4]} rotation={[-Math.PI / 2, 0, -0.35]} scale={1.9} />
      {/* mantel clock at the back */}
      <primitive object={items.clock} position={[-0.38, 0.054 * 0.62, -0.64]} rotation={[0, 0.38, 0]} scale={0.62} />
      {/* oil lamp, the main warm light */}
      <group position={[0.5, 0, -0.56]}>
        <primitive object={items.lamp} scale={0.36} />
        <pointLight ref={lampLight} position={[0, 0.18, 0]} color="#ffb060" intensity={0.55} distance={2.2} decay={1.5} castShadow={false} />
        <group position={[0, 0.178, 0]}>
          <FlameGlow size={0.13} phase={1.3} />
        </group>
      </group>
      {/* magnifying glass and a brass compass near the board */}
      <primitive object={items.glass} position={[-0.43, 0.013, -0.3]} rotation={[-Math.PI / 2, 0, 2.3]} scale={0.85} />
      <primitive object={items.compass} position={[-0.17, 0.002, -0.4]} rotation={[0, 0.5, 0]} scale={1.2} />
      <primitive object={items.oilcan} position={[0.7, 0, -0.62]} rotation={[0, -0.6, 0]} scale={0.6} />
    </group>
  );
}

function Lighting({ orientation }: { orientation: Orientation }) {
  const key = useRef<THREE.SpotLight>(null);
  const { scene } = useThree();
  useEffect(() => {
    if (key.current) {
      key.current.target.position.set(0, 0, 0);
      scene.add(key.current.target);
    }
  }, [scene]);
  void orientation;
  return (
    <>
      <ambientLight color="#6b4e34" intensity={0.16} />
      <hemisphereLight args={['#ffd9a8', '#1a0f08', 0.18]} />
      {/* warm key light from the lamp side */}
      <spotLight
        ref={key}
        position={[0.85, 1.35, 0.25]}
        color="#ffc27e"
        intensity={5.4}
        angle={0.55}
        penumbra={0.85}
        decay={1.4}
        distance={6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* daylight through the great dial behind: a cool-cream rim on every metal edge */}
      <directionalLight position={[-0.3, 1.2, -2]} color="#ffe6bf" intensity={0.9} />
    </>
  );
}

function CameraRig() {
  const { camera } = useThree();
  const controls = useRef<any>(null);
  useEffect(() => {
    camera.position.set(0, 0.5, 0.74);
    camera.lookAt(0, 0, -0.02);
    controls.current?.target.set(0, 0, -0.02);
    controls.current?.update();
  }, [camera]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      minDistance={0.42}
      maxDistance={1.3}
      minPolarAngle={0.12}
      maxPolarAngle={1.2}
      minAzimuthAngle={-0.8}
      maxAzimuthAngle={0.8}
      rotateSpeed={0.5}
      zoomSpeed={0.6}
    />
  );
}

/* ------------------------------------------------------------------ scene */

function Scene(props: WorkshopProps) {
  const { fen, orientation, canMove, turn, onSquareClick, onDragStart, onDrop, lastMove } = props;
  const idRef = useRef(0);
  const piecesRef = useRef<PlacedPiece[]>([]);
  const removedRef = useRef<{ piece: PlacedPiece; at: [number, number]; delay: number }[]>([]);
  const routesRef = useRef<Record<number, { route: number[]; jump: boolean }>>({});

  const pieces = useMemo(() => {
    const prev = piecesRef.current;
    const lastPath = lastMove?.path ?? null;
    const next = reconcile(prev, piecesFromFen(fen), () => ++idRef.current, lastPath);
    const nextIds = new Set(next.map((p) => p.id));
    const prevById = new Map(prev.map((p) => [p.id, p]));
    // the moving piece follows the path of the move (hop by hop for multi-jumps)
    routesRef.current = {};
    for (const p of next) {
      const before = prevById.get(p.id);
      if (!before || before.square === p.square) continue;
      let route = [before.square, p.square];
      let jump = false;
      if (lastMove && lastPath && lastPath[lastPath.length - 1] === p.square) {
        const i = lastPath.indexOf(before.square);
        if (i >= 0) {
          route = lastPath.slice(i);
          jump = lastMove.captures.length > 0;
        }
      }
      routesRef.current[p.id] = { route, jump };
    }
    // captured pieces vanish as the jumper passes over them
    removedRef.current = prev
      .filter((p) => !nextIds.has(p.id))
      .map((p) => {
        const ci = lastMove?.captures.indexOf(p.square) ?? -1;
        return { piece: p, at: squareToXZ(p.square, orientation), delay: ci >= 0 ? (ci + 0.5) * HOP : 0 };
      });
    piecesRef.current = next;
    return next;
  }, [fen, orientation]);

  const [wrecks, setWrecks] = useState<{ key: number; piece: PlacedPiece; at: [number, number]; delay: number }[]>([]);
  useEffect(() => {
    if (!removedRef.current.length) return;
    const add = removedRef.current.map((r) => ({ ...r, key: ++idRef.current }));
    removedRef.current = [];
    setWrecks((w) => [...w, ...add]);
  }, [pieces]);

  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState(false);
  const controls = useThree((s) => s.controls) as any;
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    if (controls) controls.enabled = !dragging;
  }, [dragging, controls]);

  const setCursor = (c: string) => {
    gl.domElement.style.cursor = c;
  };

  const handlePiecePointerDown = (e: ThreeEvent<PointerEvent>, p: PlacedPiece) => {
    e.stopPropagation();
    // A piece standing in front can hide part of the square behind it. While a move is being
    // entered, a click that also passes over a legal landing square means that square.
    if (props.selectedPath.length) {
      const hop = e.intersections
        .map((i) => i.object.userData?.square as number | undefined)
        .find((sq) => sq !== undefined && sq !== p.square && sq in props.nextHops);
      if (hop) {
        onSquareClick(hop);
        return;
      }
    }
    if (!canMove || p.side !== turn) {
      onSquareClick(p.square);
      return;
    }
    const hit = new THREE.Vector3();
    e.ray.intersectPlane(BOARD_PLANE, hit);
    dragRef.current = { id: p.id, from: p.square, point: hit, moved: false, startX: e.clientX, startY: e.clientY };
    setDragging(true);
    onDragStart(p.square);
    gl.domElement.setPointerCapture(e.pointerId);
    setCursor('grabbing');
  };

  // window-level move/up so a drag survives leaving the piece
  useEffect(() => {
    if (!dragging) return;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const camera = (controls?.object ?? null) as THREE.Camera | null;
    const toBoard = (ev: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      if (!camera) return null;
      ray.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      return ray.ray.intersectPlane(BOARD_PLANE, hit) ? hit : null;
    };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const hit = toBoard(ev);
      if (hit) d.point.copy(hit);
      // only a movement with the button held is a drag (hover moves after a click are not)
      if (!d.moved && ev.buttons & 1 && Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) > 6) d.moved = true;
    };
    const up = (ev: PointerEvent) => {
      const d = dragRef.current;
      setDragging(false);
      setCursor('');
      if (!d) return;
      if (d.moved) {
        const hit = toBoard(ev);
        const to = hit ? xzToSquare(hit.x, hit.z, orientation) : 0;
        if (to && to !== d.from) onDrop(d.from, to);
      }
      // a short press is a click: selection already happened in onDragStart
      setTimeout(() => {
        dragRef.current = null;
      }, 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [dragging, orientation, onDrop, controls, gl]);

  const selected = props.selectedPath.length ? props.selectedPath[props.selectedPath.length - 1] : null;

  // Dev-only test hook: where a square's centre lands on screen (used by the end-to-end tests).
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as any).__ctProject = (sq: number) => {
      const [x, z] = squareToXZ(sq, orientation);
      const v = new THREE.Vector3(x, BOARD_TOP, z).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
    };
    return () => {
      delete (window as any).__ctProject;
    };
  }, [orientation, camera, gl]);

  return (
    <>
      <fog attach="fog" args={['#160d07', 1.0, 2.6]} />
      <Lighting orientation={orientation} />
      <Environment files="/textures/industrial_wooden_attic_1k.hdr" environmentIntensity={0.45} />
      <Workbench />
      <BoardBody orientation={orientation} />
      <SquareMarks
        orientation={orientation}
        selectedPath={props.selectedPath}
        nextHops={props.nextHops}
        forced={props.forced}
        lastMove={lastMove}
        onSquare={onSquareClick}
      />
      {props.marks.map((m) => (
        <CoachRing key={`${m.kind}${m.square}`} square={m.square} kind={m.kind} orientation={orientation} />
      ))}
      {props.arrows.map((a, i) => (
        <PathArrow key={`${a.path.join('-')}${i}`} path={a.path} orientation={orientation} color={a.color} />
      ))}
      {pieces.map((p) => (
        <Piece
          key={p.id}
          piece={p}
          orientation={orientation}
          route={routesRef.current[p.id]?.route ?? null}
          jump={routesRef.current[p.id]?.jump ?? false}
          dragRef={dragRef}
          interactive={canMove && p.side === turn}
          selected={selected === p.square}
          onPointerDown={handlePiecePointerDown}
          onHover={(on) => !dragRef.current && setCursor(on ? 'grab' : '')}
        />
      ))}
      {wrecks.map((w) => (
        <group key={w.key}>
          <Wreck piece={w.piece} at={w.at} delay={w.delay} onDone={() => setWrecks((list) => list.filter((x) => x.key !== w.key))} />
          <SteamPuffs position={[w.at[0], BOARD_TOP + 0.01, w.at[1]]} delay={w.delay} count={12} spread={0.035} rise={0.11} life={1.1} size={0.055} />
        </group>
      ))}
      <Graveyard fen={fen} orientation={orientation} />
      <Mechanism />
      <SteamWorks />
      <Props />
      {/* dust motes drifting in the light from the dial */}
      <Sparkles count={70} scale={[1.6, 0.7, 1.3]} position={[0, 0.4, -0.1]} size={1.4} speed={0.18} color="#ffd9a0" opacity={0.55} noise={1.2} />
      <CameraRig />
    </>
  );
}

export default function Workshop(props: WorkshopProps & { height: number }) {
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
      camera={{ fov: 36, near: 0.02, far: 20, position: [0, 0.5, 0.74] }}
      style={{ height: props.height, touchAction: 'none' }}
    >
      <Suspense fallback={null}>
        <Scene {...props} />
      </Suspense>
    </Canvas>
  );
}

useGLTF.preload('/models/vintage_pocket_watch/vintage_pocket_watch.gltf');
