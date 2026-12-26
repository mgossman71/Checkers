import { COACH_LEVELS, type AdminUser, type CoachLevel, type PublicUser, type TimeControl, type User } from '../types.js';

export function normalizeCoachLevel(v: string | null | undefined): CoachLevel {
  return COACH_LEVELS.includes(v as CoachLevel) ? (v as CoachLevel) : 'guided';
}

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'player';
  created_at: string;
  is_active: number;
  title: string | null;
  rating_blitz: number;
  rating_rapid: number;
  rating_unlimited: number;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  coach_enabled: number;
  coach_level: string;
}

export function mapUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at,
    isActive: !!row.is_active,
    ratingBlitz: row.rating_blitz,
    ratingRapid: row.rating_rapid,
    ratingUnlimited: row.rating_unlimited,
    gamesPlayed: row.games_played,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    coachEnabled: !!row.coach_enabled,
    coachLevel: normalizeCoachLevel(row.coach_level),
  };
}

export function toPublicUser(row: UserRow, online?: boolean): PublicUser {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    title: row.title,
    ratings: { blitz: row.rating_blitz, rapid: row.rating_rapid, unlimited: row.rating_unlimited },
    record: { gamesPlayed: row.games_played, wins: row.wins, losses: row.losses, draws: row.draws },
    online,
  };
}

/** The signed-in user's own view of themselves (adds email and coach settings). */
export function toSelfUser(row: UserRow): PublicUser {
  return { ...toPublicUser(row), email: row.email, coach: { enabled: !!row.coach_enabled, level: normalizeCoachLevel(row.coach_level) } };
}

export function toAdminUser(row: UserRow): AdminUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role,
    isActive: !!row.is_active,
    coachEnabled: !!row.coach_enabled,
    coachLevel: normalizeCoachLevel(row.coach_level),
    createdAt: row.created_at,
    gamesPlayed: row.games_played,
    ratingBlitz: row.rating_blitz,
  };
}

export function ratingColumnFor(tc: TimeControl): 'rating_blitz' | 'rating_rapid' | 'rating_unlimited' {
  switch (tc) {
    case 'blitz':
      return 'rating_blitz';
    case 'rapid':
      return 'rating_rapid';
    default:
      return 'rating_unlimited';
  }
}
