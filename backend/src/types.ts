import type { Side } from './checkers/rules.js';

export type Role = 'admin' | 'player';

/**
 * How much help the coach gives (chosen by the player; an admin switches the coach on per user).
 *  - off:      the coach is muted
 *  - feedback: grades each of your moves and shows the better move; hints on request
 *  - guided:   + warns about pieces that can be jumped and highlights the pieces worth moving
 *  - full:     + draws the moves the coach would play as arrows on the board
 */
export type CoachLevel = 'off' | 'feedback' | 'guided' | 'full';
export const COACH_LEVELS: CoachLevel[] = ['off', 'feedback', 'guided', 'full'];

export interface User {
  id: number;
  username: string;
  email: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
  isActive: boolean;
  ratingBlitz: number;
  ratingRapid: number;
  ratingUnlimited: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  coachEnabled: boolean;
  coachLevel: CoachLevel;
}

export interface PublicUser {
  id: number;
  username: string;
  email?: string;
  role: Role;
  createdAt: string;
  title?: string | null;
  ratings: { blitz: number; rapid: number; unlimited: number };
  record: { gamesPlayed: number; wins: number; losses: number; draws: number };
  online?: boolean;
  /** Only present for the signed-in user themselves. */
  coach?: { enabled: boolean; level: CoachLevel };
}

/** What admins see in user management. */
export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: Role;
  isActive: boolean;
  coachEnabled: boolean;
  coachLevel: CoachLevel;
  createdAt: string;
  gamesPlayed: number;
  ratingBlitz: number;
}

export type TimeControl = 'blitz' | 'rapid' | 'unlimited';

export interface TimeControlConfig {
  key: TimeControl;
  label: string;
  /** base seconds; 0 => untimed */
  baseSeconds: number;
  /** seconds added after each of your moves */
  incrementSeconds: number;
}

export const TIME_CONTROLS: Record<TimeControl, TimeControlConfig> = {
  blitz: { key: 'blitz', label: 'Blitz · 5+3', baseSeconds: 300, incrementSeconds: 3 },
  rapid: { key: 'rapid', label: 'Rapid · 15+10', baseSeconds: 900, incrementSeconds: 10 },
  unlimited: { key: 'unlimited', label: 'Casual · untimed', baseSeconds: 0, incrementSeconds: 0 },
};

/** Winning side, 'draw', or null (ongoing or abandoned). */
export type GameResult = Side | 'draw' | null;
export type EndReason = 'no-moves' | 'resignation' | 'timeout' | 'agreement' | 'forty-moves' | 'repetition' | 'abandoned' | null;
export type GameStatus = 'active' | 'finished';
