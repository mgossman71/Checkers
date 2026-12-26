import { useEffect, useId, useMemo, useState } from 'react';
import { gearPath } from '../lib/gear';

/* ------------------------------------------------------------------ gear trains */

interface GearSpec {
  teeth: number;
  cx: number;
  cy: number;
  r: number; // pitch radius
  phase: number; // degrees
  dir: 1 | -1;
}

/**
 * Lay out a chain of meshing gears: each gear meshes with the previous one, placed at `angle`
 * (degrees) around it. All gears share one tooth size (module), so they truly mesh, and each
 * gear's starting rotation is chosen so its gaps line up with its neighbour's teeth.
 */
function chain(module: number, start: { teeth: number; cx: number; cy: number }, links: { teeth: number; angle: number }[]): GearSpec[] {
  const first: GearSpec = { ...start, r: (module * start.teeth) / 2, phase: 0, dir: 1 };
  const out = [first];
  let prev = first;
  for (const l of links) {
    const r = (module * l.teeth) / 2;
    const th = (l.angle * Math.PI) / 180;
    const cx = prev.cx + Math.cos(th) * (prev.r + r);
    const cy = prev.cy + Math.sin(th) * (prev.r + r);
    const stepP = 360 / prev.teeth;
    const stepN = 360 / l.teeth;
    const fracP = ((((l.angle - prev.phase) % stepP) + stepP) % stepP) / stepP;
    const phase = l.angle + 180 + fracP * stepN - 0.5 * stepN;
    const g: GearSpec = { teeth: l.teeth, cx, cy, r, phase, dir: (prev.dir * -1) as 1 | -1 };
    out.push(g);
    prev = g;
  }
  return out;
}

function GearTrain({ gears, module, viewBox, className, style, basePeriod, tone }: { gears: GearSpec[]; module: number; viewBox: string; className?: string; style?: React.CSSProperties; basePeriod: number; tone: 'near' | 'far' }) {
  const id = useId().replace(/:/g, '');
  const t0 = gears[0].teeth;
  return (
    <svg className={`tower-gear ${className ?? ''}`} style={style} viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id={`${id}g`} cx="45%" cy="25%" r="85%">
          {tone === 'near' ? (
            <>
              <stop offset="0" stopColor="#4a3420" />
              <stop offset="0.6" stopColor="#24180e" />
              <stop offset="1" stopColor="#120c07" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#6a4a26" />
              <stop offset="0.7" stopColor="#3a2814" />
              <stop offset="1" stopColor="#21160b" />
            </>
          )}
        </radialGradient>
      </defs>
      {gears.map((g, i) => {
        const rOuter = g.r + module * 0.85;
        const rRoot = g.r - module * 1.0;
        const big = g.teeth >= 18;
        const d = gearPath(g.teeth, rOuter, rRoot, big ? { spokes: g.teeth >= 28 ? 6 : 5, rimWidth: module * 2.6, hubR: rRoot * 0.3, spokeWidth: module * 1.6, hole: module * 1.1 } : { hole: module * 1.2 });
        const period = (basePeriod * g.teeth) / t0;
        return (
          <g key={i} transform={`translate(${g.cx} ${g.cy}) rotate(${g.phase})`}>
            <g style={{ animationDuration: `${period}s`, animationDirection: g.dir === 1 ? 'normal' : 'reverse' }}>
              <path d={d} fillRule="evenodd" fill={`url(#${id}g)`} stroke={tone === 'near' ? 'rgba(212,165,74,0.28)' : 'rgba(230,180,90,0.35)'} strokeWidth={module * 0.18} />
              <circle r={rRoot * (big ? 0.3 : 0.45)} fill="none" stroke="rgba(230,180,90,0.25)" strokeWidth={module * 0.25} />
            </g>
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------------ the dial */

const NUMERALS = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

function Dial() {
  const id = useId().replace(/:/g, '');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const minutes = now.getMinutes() + now.getSeconds() / 60;
  const hours = (now.getHours() % 12) + minutes / 60;
  // Seen from inside the tower the face is mirrored, so the hands sweep the other way.
  const hourDeg = -hours * 30;
  const minDeg = -minutes * 6;

  // stained panes: a deterministic scatter of slightly different glass tints
  const panes = useMemo(() => {
    const out: { d: string; o: number; c: string }[] = [];
    const ring = (r0: number, r1: number, n: number, seed: number) => {
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
        const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
        const p = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
        const d = `M${p(r0, a0)}L${p(r1, a0)}A${r1},${r1} 0 0,1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 0,0 ${p(r0, a0)}Z`;
        const v = Math.abs(Math.sin((i + 1) * 12.9898 + seed) * 43758.5453) % 1;
        out.push({ d, o: 0.05 + v * 0.22, c: v > 0.72 ? '#7a2a10' : v > 0.4 ? '#5a3208' : '#fff3d0' });
      }
    };
    ring(120, 300, 12, 1.3);
    ring(300, 365, 24, 7.1);
    return out;
  }, []);

  return (
    <svg className="tower-dial" viewBox="-520 -520 1040 1040" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}glass`} cx="50%" cy="46%" r="55%">
          <stop offset="0" stopColor="#fff1cf" />
          <stop offset="0.45" stopColor="#ffc979" />
          <stop offset="0.8" stopColor="#d4852f" />
          <stop offset="1" stopColor="#8a4a14" />
        </radialGradient>
        <radialGradient id={`${id}halo`} cx="50%" cy="50%" r="50%">
          <stop offset="0.7" stopColor="rgba(255,190,100,0.45)" />
          <stop offset="1" stopColor="rgba(255,150,60,0)" />
        </radialGradient>
        <radialGradient id={`${id}hub`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#ffe6a8" />
          <stop offset="0.5" stopColor="#b8862f" />
          <stop offset="1" stopColor="#3a2408" />
        </radialGradient>
        <filter id={`${id}frost`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="7" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 0.85  0 0 0 0 0.6  0 0 0 0.55 -0.12" />
        </filter>
        <clipPath id={`${id}clip`}>
          <circle r="470" />
        </clipPath>
      </defs>

      <circle r="520" fill={`url(#${id}halo)`} />
      <circle r="470" fill={`url(#${id}glass)`} />
      <g clipPath={`url(#${id}clip)`}>
        <rect x="-470" y="-470" width="940" height="940" filter={`url(#${id}frost)`} opacity="0.5" />
        {panes.map((p, i) => (
          <path key={i} d={p.d} fill={p.c} opacity={p.o} />
        ))}
      </g>

      {/* iron mullions that hold the glass */}
      <g stroke="#160c06" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} x1="0" y1="-120" x2="0" y2="-470" strokeWidth="9" transform={`rotate(${i * 30})`} />
        ))}
        {Array.from({ length: 24 }, (_, i) => (
          <line key={`m${i}`} x1="0" y1="-300" x2="0" y2="-365" strokeWidth="4" transform={`rotate(${i * 15 + 7.5})`} />
        ))}
        <circle r="120" fill="none" strokeWidth="14" />
        <circle r="300" fill="none" strokeWidth="9" />
        <circle r="365" fill="none" strokeWidth="7" />
      </g>

      {/* chapter ring, numerals reversed because we are behind the glass */}
      <circle r="410" fill="none" stroke="rgba(26,14,6,0.55)" strokeWidth="80" />
      <g transform="scale(-1 1)">
        {Array.from({ length: 60 }, (_, i) => (
          <rect key={i} x={i % 5 === 0 ? -4 : -1.5} y={-452} width={i % 5 === 0 ? 8 : 3} height={i % 5 === 0 ? 20 : 10} fill="#1a0e06" transform={`rotate(${i * 6})`} />
        ))}
        {NUMERALS.map((n, i) => {
          const a = (i * 30 * Math.PI) / 180;
          const x = Math.sin(a) * 398;
          const y = -Math.cos(a) * 398;
          return (
            <text key={n} x={x} y={y} transform={`rotate(${i * 30} ${x} ${y})`} textAnchor="middle" dominantBaseline="central" fontFamily="'Cinzel Decorative', Georgia, serif" fontWeight="700" fontSize="58" fill="#1a0e06">
              {n}
            </text>
          );
        })}
      </g>

      {/* outer iron bezel with rivets */}
      <circle r="485" fill="none" stroke="#120a05" strokeWidth="34" />
      <circle r="470" fill="none" stroke="rgba(212,165,74,0.35)" strokeWidth="2" />
      {Array.from({ length: 48 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        return <circle key={i} cx={Math.cos(a) * 485} cy={Math.sin(a) * 485} r="5" fill="#5a4024" stroke="#0c0703" strokeWidth="1.5" />;
      })}

      {/* hands (silhouettes against the light) */}
      <g className="tower-dial-hand" style={{ transform: `rotate(${hourDeg}deg)` }}>
        <path d="M-14 40 L-10 -150 C-40 -170 -40 -215 0 -250 C40 -215 40 -170 10 -150 L14 40 Z" fill="#120904" />
        <circle cx="0" cy="-200" r="16" fill="#ffd28a" opacity="0.5" />
      </g>
      <g className="tower-dial-hand" style={{ transform: `rotate(${minDeg}deg)` }}>
        <path d="M-9 70 L-6 -330 L0 -390 L6 -330 L9 70 Z" fill="#120904" />
        <circle cx="0" cy="60" r="26" fill="#120904" />
      </g>
      <circle r="34" fill={`url(#${id}hub)`} stroke="#120904" strokeWidth="6" />
    </svg>
  );
}

/* ------------------------------------------------------------------ backdrop */

/**
 * Fixed full-screen backdrop behind every page: inside the clocktower, looking at the back of the
 * great dial with daylight pouring through it. The hands show the real time (mirrored), the
 * pendulum swings, gear trains turn in the shadows, and steam and dust drift through the light.
 */
export function ClockBackdrop() {
  const motes = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        left: `${(i * 37 + 11) % 100}%`,
        delay: `${(i * 1.9) % 14}s`,
        duration: `${12 + ((i * 5) % 10)}s`,
        size: 1.5 + (i % 3) * 0.8,
        drift: `${((i * 23) % 80) - 40}px`,
      })),
    [],
  );
  const puffs = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        left: `${[4, 18, 33, 61, 74, 88, 47][i]}%`,
        delay: `${i * 3.3}s`,
        duration: `${20 + (i % 3) * 6}s`,
        drift: `${(i % 2 ? 1 : -1) * (40 + i * 12)}px`,
      })),
    [],
  );

  const M = 14;
  const left = useMemo(() => chain(M, { teeth: 36, cx: 240, cy: 660 }, [{ teeth: 14, angle: -38 }, { teeth: 22, angle: -95 }]), []);
  const right = useMemo(() => chain(M, { teeth: 30, cx: 520, cy: 640 }, [{ teeth: 12, angle: -140 }, { teeth: 18, angle: -70 }]), []);
  const far = useMemo(() => chain(10, { teeth: 24, cx: 200, cy: 200 }, [{ teeth: 10, angle: 20 }]), []);

  return (
    <div className="tower" aria-hidden="true">
      <div className="tower-wall" />
      <Dial />
      <div className="tower-shafts" />
      {/* the pendulum, silhouetted against the glass */}
      <svg className="tower-pendulum" viewBox="0 0 60 1000" preserveAspectRatio="xMidYMin meet">
        <defs>
          <radialGradient id="pendBob" cx="38%" cy="32%" r="75%">
            <stop offset="0" stopColor="#ffe2a0" />
            <stop offset="0.45" stopColor="#a8792a" />
            <stop offset="1" stopColor="#2a1a08" />
          </radialGradient>
        </defs>
        <rect x="27" y="0" width="6" height="820" fill="#100804" />
        <rect x="24" y="300" width="12" height="20" fill="#100804" />
        <circle cx="30" cy="860" r="28" fill="url(#pendBob)" stroke="#100804" strokeWidth="4" />
      </svg>
      <div className="tower-gears">
        <GearTrain gears={far} module={10} viewBox="0 0 520 420" basePeriod={150} tone="far" style={{ right: '-4vmin', top: '6vmin', width: '42vmin', opacity: 0.5, filter: 'blur(1.5px)' }} />
        <GearTrain gears={left} module={M} viewBox="0 0 700 900" basePeriod={120} tone="near" style={{ left: '-14vmin', bottom: '-30vmin', width: '62vmin', opacity: 0.92 }} />
        <GearTrain gears={right} module={M} viewBox="0 0 800 900" basePeriod={100} tone="near" style={{ right: '-16vmin', bottom: '-34vmin', width: '64vmin', opacity: 0.9 }} />
      </div>
      <div className="tower-steam">
        {puffs.map((p, i) => (
          <span key={i} className="steam-puff" style={{ left: p.left, animationDelay: p.delay, animationDuration: p.duration, '--drift': p.drift } as React.CSSProperties} />
        ))}
      </div>
      <div className="tower-motes">
        {motes.map((m, i) => (
          <span
            key={i}
            className="mote"
            style={{ left: m.left, width: m.size, height: m.size, animationDelay: m.delay, animationDuration: m.duration, '--drift': m.drift } as React.CSSProperties}
          />
        ))}
      </div>
      <div className="tower-scrim" />
    </div>
  );
}
