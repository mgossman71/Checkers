import type { Side } from './checkers';

export const TIME_CONTROL_LABELS: Record<string, string> = {
  blitz: 'Blitz · 5+3',
  rapid: 'Rapid · 15+10',
  unlimited: 'Casual · untimed',
};
export const TIME_CONTROLS = ['blitz', 'rapid', 'unlimited'] as const;

export const SIDE_NAME: Record<Side, string> = { brass: 'Cog Crew', iron: 'Iron Legion' };
export const SIDE_SHORT: Record<Side, string> = { brass: 'Brass', iron: 'Iron' };

export const LEVELS = [
  { v: 1, label: 'Apprentice', desc: 'Makes careless moves. Good for learning.' },
  { v: 2, label: 'Journeyman', desc: 'Sees simple shots and plays sensibly.' },
  { v: 3, label: 'Engineer', desc: 'Calculates deep exchanges. A real test.' },
  { v: 4, label: 'Master', desc: 'Thinks hard on every move. Few escape.' },
];
export const levelName = (v: number | null | undefined) => LEVELS.find((l) => l.v === v)?.label ?? 'Automaton';

export const END_REASON_TEXT: Record<string, string> = {
  'no-moves': 'no moves left',
  resignation: 'resignation',
  timeout: 'time ran out',
  agreement: 'agreement',
  'forty-moves': 'the forty-move rule',
  repetition: 'threefold repetition',
  abandoned: 'challenge called off',
};

export function formatClock(ms: number | null): string {
  if (ms == null) return '∞';
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** W / L / ½ from my point of view. */
export function resultText(result: string | null, myId: number | null, brassId: number | null): string {
  if (!result) return '—';
  if (result === 'draw') return '½';
  if (!myId) return result === 'brass' ? 'Brass' : 'Iron';
  const iAmBrass = myId === brassId;
  return (result === 'brass') === iAmBrass ? 'W' : 'L';
}

export function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
