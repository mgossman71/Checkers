import type { Side } from './checkers';

/** How much help the coach gives (player's choice; an admin switches the coach on per user). */
export type CoachLevel = 'off' | 'feedback' | 'guided' | 'full';

export interface PublicUser {
  id: number;
  username: string;
  email?: string;
  role: 'admin' | 'player';
  createdAt: string;
  title?: string | null;
  ratings: { blitz: number; rapid: number; unlimited: number };
  record: { gamesPlayed: number; wins: number; losses: number; draws: number };
  online?: boolean;
  /** Only on the signed-in user. */
  coach?: { enabled: boolean; level: CoachLevel };
}

export interface GameSummary {
  id: number;
  status: string;
  timeControl: string;
  rated: boolean;
  result: Side | 'draw' | null;
  endReason: string | null;
  brassId: number | null;
  ironId: number | null;
  brassUsername: string | null;
  ironUsername: string | null;
  vsComputer: boolean;
  computerLevel: number | null;
  createdAt: string;
  endedAt: string | null;
  plyCount: number;
}

export interface LiveMove {
  ply: number;
  notation: string;
  path: number[];
  captures: number[];
  crowned: boolean;
  side: Side;
  fenAfter: string;
}

export interface LastMove {
  path: number[];
  captures: number[];
  side: Side;
  notation: string;
  crowned: boolean;
}

export interface Snapshot {
  id: number;
  fen: string;
  turn: Side;
  status: 'active' | 'finished';
  result: Side | 'draw' | null;
  endReason: string | null;
  timeControl: string;
  rated: boolean;
  vsComputer: boolean;
  computerLevel: number | null;
  brass: { id: number | null; username: string | null };
  iron: { id: number | null; username: string | null };
  clocks: { brass: number | null; iron: number | null };
  clocksRunning: boolean;
  lastMove: LastMove | null;
  ply: number;
  quietPlies: number;
  drawOfferBy: Side | null;
  moves: { notation: string; side: Side; path: number[]; captures: number[]; crowned: boolean }[];
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: 'admin' | 'player';
  isActive: boolean;
  coachEnabled: boolean;
  coachLevel: CoachLevel;
  createdAt: string;
  gamesPlayed: number;
  ratingBlitz: number;
}

export interface CoachSuggestion { notation: string; path: number[]; score: number; reasons: string[] }
export interface CoachThreat { message: string; squares: number[]; severity: 'info' | 'warning' | 'danger' }
export interface CoachAdvice {
  evaluation: { score: number; summary: string } | null;
  threats: CoachThreat[];
  suggestions: CoachSuggestion[];
  focusSquares: number[];
  nudge?: string | null;
  tip: string | null;
}
export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export interface CoachFeedback {
  notation: string;
  path: number[];
  quality: MoveQuality;
  loss: number;
  best: { notation: string; path: number[] } | null;
  headline: string;
  details: string[];
}
export interface CoachGameReview {
  accuracy: number;
  counts: Record<MoveQuality, number>;
  turningPoints: (CoachFeedback & { ply: number; moveNumber: number; fenBefore: string })[];
}

export interface Analysis {
  brass: { accuracy: number; mistakes: number; blunders: number };
  iron: { accuracy: number; mistakes: number; blunders: number };
  moves: { ply: number; side: Side; loss: number; best: string | null; quality: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' }[];
}

export interface ChatMessage {
  id: number;
  channel: string;
  from: { id: number; username: string };
  to: number | null;
  text: string;
  at: string;
}
export interface ChatConversation {
  user: { id: number; username: string; isActive: boolean };
  last: ChatMessage;
  unread: number;
}

export interface Achievement {
  slug: string;
  title: string;
  description: string;
  icon: string;
  awarded_at: string | null;
}

async function request<T>(url: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...opts,
    headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err: any = new Error(data?.error || `Request failed (${res.status})`);
    err.details = data;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

const post = (body?: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body ?? {}) });

export const api = {
  me: () => request<{ user: PublicUser }>('/api/auth/me'),
  registrationMode: () => request<{ openRegistration: boolean }>('/api/auth/registration-mode'),
  login: (username: string, password: string) => request<{ user: PublicUser }>('/api/auth/login', post({ username, password })),
  register: (username: string, email: string, password: string, inviteCode?: string) =>
    request<{ user: PublicUser }>('/api/auth/register', post({ username, email, password, inviteCode })),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', post()),

  setupStatus: () => request<{ needsSetup: boolean }>('/api/setup/status'),
  setup: (username: string, email: string, password: string) => request<{ user: PublicUser }>('/api/setup', post({ username, email, password })),

  users: () => request<{ users: PublicUser[] }>('/api/users'),
  leaderboard: (tc: string) => request<{ timeControl: string; leaderboard: PublicUser[] }>(`/api/users/leaderboard?timeControl=${tc}`),
  history: () => request<{ history: { time_control: string; rating_before: number; rating_after: number; delta: number; created_at: string }[] }>('/api/users/me/history'),
  achievements: () => request<{ achievements: Achievement[] }>('/api/users/me/achievements'),

  games: () => request<{ games: GameSummary[] }>('/api/games'),
  game: (id: number) => request<{ game: GameSummary & { pdn: string | null }; events: LiveMove[] }>(`/api/games/${id}`),
  gameAnalysis: (id: number) => request<{ analysis: Analysis; moveCount: number }>(`/api/games/${id}/analysis`),

  adminUsers: () => request<{ users: AdminUser[] }>('/api/admin/users'),
  adminCreateUser: (body: { username: string; email: string; password: string; role: 'admin' | 'player'; coachEnabled: boolean }) => request<{ user: AdminUser }>('/api/admin/users', post(body)),
  adminUpdateUser: (id: number, body: Partial<{ username: string; email: string; role: 'admin' | 'player'; isActive: boolean; coachEnabled: boolean; coachLevel: CoachLevel; password: string }>) =>
    request<{ user: AdminUser }>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  adminDeleteUser: (id: number) => request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' }),

  setCoachLevel: (level: CoachLevel) => request<{ user: PublicUser }>('/api/users/me/coach', { method: 'PATCH', body: JSON.stringify({ level }) }),
  coachAdvise: (fen: string, gameId?: number, hint = false) => request<{ level: CoachLevel; advice: CoachAdvice | null }>('/api/coach/advise', post({ fen, gameId, hint })),
  coachReview: (fenBefore: string, path: number[], gameId?: number) => request<{ level: CoachLevel; feedback: CoachFeedback | null }>('/api/coach/review', post({ fenBefore, path, gameId })),
  coachGameReview: (gameId: number) => request<{ review: CoachGameReview }>(`/api/coach/games/${gameId}/review`),

  chatOverview: () => request<{ hallUnread: number; conversations: ChatConversation[] }>('/api/chat/overview'),
  chatHall: (before?: number) => request<{ messages: ChatMessage[] }>(`/api/chat/hall${before ? `?before=${before}` : ''}`),
  chatDm: (userId: number, before?: number) => request<{ messages: ChatMessage[] }>(`/api/chat/dm/${userId}${before ? `?before=${before}` : ''}`),
  chatRead: (channel: string, lastId: number) => request<{ ok: boolean }>('/api/chat/read', post({ channel, lastId })),

  createInvite: () => request<{ code: string }>('/api/invites', post({})),
  invites: () => request<{ invites: { code: string; created_at: string; expires_at: string | null; used_by: string | null }[] }>('/api/invites'),
};
