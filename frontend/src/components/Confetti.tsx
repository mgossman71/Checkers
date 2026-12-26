import { useEffect, useState } from 'react';
import { gearPath } from '../lib/gear';

const COLORS = ['#d4a54a', '#f2d48a', '#c8703f', '#6fb3a0', '#f1e5c8', '#9aa6b1'];
const GEAR = gearPath(8, 5, 3.9, { hole: 1.6 });

/** A shower of little brass and copper gears when you win. */
export function Confetti({ fire }: { fire: number }) {
  const [pieces, setPieces] = useState<{ id: number; left: number; delay: number; dur: number; color: string; size: number }[]>([]);
  useEffect(() => {
    if (!fire) return;
    setPieces(
      Array.from({ length: 80 }).map((_, i) => ({
        id: fire * 1000 + i,
        left: Math.random() * 100,
        delay: Math.random() * 0.5,
        dur: 1.8 + Math.random() * 1.6,
        color: COLORS[i % COLORS.length],
        size: 10 + Math.random() * 10,
      })),
    );
    const t = setTimeout(() => setPieces([]), 3800);
    return () => clearTimeout(t);
  }, [fire]);

  if (!pieces.length) return null;
  return (
    <>
      {pieces.map((p) => (
        <svg
          key={p.id}
          className="confetti-piece"
          viewBox="-6 -6 12 12"
          width={p.size}
          height={p.size}
          style={{ left: `${p.left}vw`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }}
        >
          <path d={GEAR} fill={p.color} fillRule="evenodd" />
        </svg>
      ))}
    </>
  );
}
