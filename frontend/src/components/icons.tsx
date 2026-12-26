import { useId, type SVGProps } from 'react';
import { gearPath } from '../lib/gear';
import type { Side } from '../lib/checkers';

type P = SVGProps<SVGSVGElement>;

const base = (props: P) => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  width: 18,
  height: 18,
  ...props,
});

export const Home = (p: P) => (
  <svg {...base(p)}><path d="M4 10.5 12 4l8 6.5" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>
);
export const Book = (p: P) => (
  <svg {...base(p)}><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5Z" /><path d="M5 19.5A1.5 1.5 0 0 1 6.5 18H19v3H6.5A1.5 1.5 0 0 1 5 19.5Z" /><path d="M9 7.5h6" /></svg>
);
export const Trophy = (p: P) => (
  <svg {...base(p)}><path d="M8 4h8v4a4 4 0 0 1-8 0Z" /><path d="M8 5H5v1a3 3 0 0 0 3 3M16 5h3v1a3 3 0 0 1-3 3" /><path d="M12 12v4M9 19h6M10 16h4v3h-4z" /></svg>
);
export const Clock = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>
);
export const User = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="8" r="3.5" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></svg>
);
export const SoundOn = (p: P) => (
  <svg {...base(p)}><path d="M5 9v6h3l4 3V6L8 9Z" /><path d="M16 9a3 3 0 0 1 0 6M18.5 7a6 6 0 0 1 0 10" /></svg>
);
export const SoundOff = (p: P) => (
  <svg {...base(p)}><path d="M5 9v6h3l4 3V6L8 9Z" /><path d="M16 10l4 4M20 10l-4 4" /></svg>
);
export const LogOut = (p: P) => (
  <svg {...base(p)}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M11 12h8M15 9l3 3-3 3" /></svg>
);
export const Plus = (p: P) => (<svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>);
export const Send = (p: P) => (<svg {...base(p)}><path d="M4 12l16-7-6 16-3-6-7-3Z" /></svg>);
export const X = (p: P) => (<svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const ArrowLeft = (p: P) => (<svg {...base(p)}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>);
export const ChevronLeft = (p: P) => (<svg {...base(p)}><path d="M15 6l-6 6 6 6" /></svg>);
export const ChevronRight = (p: P) => (<svg {...base(p)}><path d="M9 6l6 6-6 6" /></svg>);
export const ChevronsLeft = (p: P) => (<svg {...base(p)}><path d="M13 6l-6 6 6 6M19 6l-6 6 6 6" /></svg>);
export const ChevronsRight = (p: P) => (<svg {...base(p)}><path d="M11 6l6 6-6 6M5 6l6 6-6 6" /></svg>);
export const Swap = (p: P) => (<svg {...base(p)}><path d="M7 4v14M4 7l3-3 3 3M17 20V6M14 17l3 3 3-3" /></svg>);
export const Flag = (p: P) => (<svg {...base(p)}><path d="M5 21V4M5 5h11l-2 4 2 4H5" /></svg>);
export const Handshake = (p: P) => (
  <svg {...base(p)}><path d="M3 11l4-4 4 2 3-2 7 5" /><path d="M7 7l-4 4 6 6 2-1" /><path d="M21 12l-5 5-3-2M14 15l-2-2M11 16l-2-2" /></svg>
);
export const Refresh = (p: P) => (
  <svg {...base(p)}><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8" /><path d="M20 4v4h-4" /><path d="M20 12a8 8 0 0 1-13.7 5.7L4 16" /><path d="M4 20v-4h4" /></svg>
);
export const Bulb = (p: P) => (
  <svg {...base(p)}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 1 3.5 10.9c-.5.4-.8 1-.9 1.6l-.1.5h-5l-.1-.5c-.1-.6-.4-1.2-.9-1.6A6 6 0 0 1 12 3Z" /></svg>
);
export const Users = (p: P) => (
  <svg {...base(p)}><circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 19a5.5 5.5 0 0 0-2-4.2" /></svg>
);
export const ChatBubble = (p: P) => (
  <svg {...base(p)}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5Z" /><path d="M8.5 8.5h7M8.5 11.5h4.5" /></svg>
);
export const Copy = (p: P) => (
  <svg {...base(p)}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
);
export const Cube = (p: P) => (
  <svg {...base(p)}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9Z" /><path d="M12 12l8-4.5M12 12v9M12 12 4 7.5" /></svg>
);
export const Grid = (p: P) => (
  <svg {...base(p)}><rect x="4" y="4" width="16" height="16" rx="1" /><path d="M4 10h16M4 16h16M10 4v16M16 4v16" /></svg>
);
export const GearIcon = (p: P) => (
  <svg viewBox="-12 -12 24 24" width={18} height={18} fill="currentColor" {...p}>
    <path fillRule="evenodd" d={gearPath(10, 11, 8.6, { hole: 3.4 })} />
  </svg>
);

/** The brand mark: a brass gear with a clock face. */
export function Emblem({ width = 32, height = 32, className = '', spin = false }: { width?: number; height?: number; className?: string; spin?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="-50 -50 100 100" width={width} height={height} className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}b`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#fbe3a2" />
          <stop offset="0.5" stopColor="#d4a54a" />
          <stop offset="1" stopColor="#6e4a14" />
        </radialGradient>
      </defs>
      <g className={spin ? 'origin-center animate-spin-slow' : ''}>
        <path fillRule="evenodd" fill={`url(#${id}b)`} stroke="#3a2610" strokeWidth="1.2" d={gearPath(16, 48, 41, { hole: 0 })} />
      </g>
      <circle r="33" fill="#1a130d" stroke="#d4a54a" strokeWidth="2.4" />
      <circle r="29" fill="none" stroke="rgba(212,165,74,0.35)" strokeWidth="1" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x="-1.2" y="-27" width="2.4" height={i % 3 === 0 ? 7 : 4} fill="#d9c9a7" transform={`rotate(${i * 30})`} />
      ))}
      <path d="M0 3 L0 -19" stroke="#f1e5c8" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M0 0 L13 9" stroke="#eccb7c" strokeWidth="3.2" strokeLinecap="round" />
      <circle r="4" fill="#d4a54a" />
    </svg>
  );
}

/**
 * Artwork for a checkers token, used on the flat board and around the UI.
 * Brass (Cog Crew): a fine-toothed brass gear with a copper hub.
 * Iron (Iron Legion): a chunky blackened-steel cog with rivets and a hex nut.
 */
export function CogToken({ side, king = false, size = 40, className = '', glow = false }: { side: Side; king?: boolean; size?: number; className?: string; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  const brass = side === 'brass';
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} className={className} aria-label={`${brass ? 'Brass' : 'Iron'} ${king ? 'king' : 'piece'}`}>
      <defs>
        <radialGradient id={`${id}f`} cx="34%" cy="28%" r="85%">
          {brass ? (
            <>
              <stop offset="0" stopColor="#fff0bf" />
              <stop offset="0.35" stopColor="#e2b45a" />
              <stop offset="0.75" stopColor="#a8761f" />
              <stop offset="1" stopColor="#5e3d0c" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#c9d2db" />
              <stop offset="0.3" stopColor="#6c7681" />
              <stop offset="0.75" stopColor="#343a41" />
              <stop offset="1" stopColor="#15181b" />
            </>
          )}
        </radialGradient>
        <radialGradient id={`${id}h`} cx="40%" cy="35%" r="70%">
          {brass ? (
            <>
              <stop offset="0" stopColor="#f4b48a" />
              <stop offset="1" stopColor="#8a3f1c" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#e8edf2" />
              <stop offset="1" stopColor="#59626c" />
            </>
          )}
        </radialGradient>
        <filter id={`${id}s`} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.4" floodColor="#000" floodOpacity="0.6" />
          {glow && <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#ffd27a" floodOpacity="0.9" />}
        </filter>
      </defs>
      <g filter={`url(#${id}s)`}>
        <path
          fillRule="evenodd"
          fill={`url(#${id}f)`}
          stroke={brass ? '#4a2f0a' : '#0b0d0f'}
          strokeWidth="1.4"
          d={brass ? gearPath(20, 46, 41) : gearPath(12, 46, 39)}
        />
        <circle r={brass ? 33 : 32} fill="none" stroke={brass ? 'rgba(80,50,10,0.55)' : 'rgba(0,0,0,0.6)'} strokeWidth="2" />
        <circle r={brass ? 31.5 : 30.5} fill="none" stroke={brass ? 'rgba(255,235,180,0.5)' : 'rgba(220,230,240,0.25)'} strokeWidth="1" />
        {brass ? (
          <>
            <circle r="22" fill="none" stroke={`url(#${id}h)`} strokeWidth="5" />
            {!king && <path fillRule="evenodd" fill={`url(#${id}h)`} stroke="#5a2a10" strokeWidth="0.8" d={gearPath(8, 13, 10, { hole: 4 })} />}
          </>
        ) : (
          <>
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i / 8) * Math.PI * 2;
              return <circle key={i} cx={Math.cos(a) * 23} cy={Math.sin(a) * 23} r="3.2" fill={`url(#${id}h)`} stroke="#111" strokeWidth="0.6" />;
            })}
            {!king && <path fill={`url(#${id}h)`} stroke="#111" strokeWidth="0.8" d="M12 0L6 10.4H-6L-12 0L-6 -10.4H6Z M4.5 0A4.5 4.5 0 1 0 -4.5 0A4.5 4.5 0 1 0 4.5 0Z" fillRule="evenodd" />}
          </>
        )}
        {king && (
          <g>
            <circle r="15" fill={brass ? '#2a1a08' : '#1a0c08'} stroke={brass ? '#f3d58f' : '#ff9a5a'} strokeWidth="1.5" />
            <path
              d="M-10 5 L-11 -6 L-5 -1 L0 -9 L5 -1 L11 -6 L10 5 Z"
              fill={brass ? '#ffd772' : '#ff8a3d'}
              stroke={brass ? '#7a4d10' : '#5a1a05'}
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <rect x="-10" y="6" width="20" height="3" rx="1" fill={brass ? '#ffd772' : '#ff8a3d'} />
          </g>
        )}
      </g>
    </svg>
  );
}
