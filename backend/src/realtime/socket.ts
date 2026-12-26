import type { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/client.js';
import { verifyToken } from '../auth/token.js';
import { HALL, MAX_LEN, dmChannel, saveMessage } from '../services/chat.js';
import { config } from '../config.js';
import { TIME_CONTROLS, type TimeControl } from '../types.js';
import type { EngineLevel } from '../checkers/engine.js';
import { toFen } from '../checkers/rules.js';
import { ratingColumnFor } from '../db/mappers.js';
import { achievementInfo } from '../services/achievements.js';
import { hint, think } from '../services/engine.js';
import {
  abandonGame,
  acceptDraw,
  activeGameIds,
  checkFlag,
  computerToMove,
  createGame,
  getActive,
  loadGame,
  makeMove,
  msUntilFlag,
  offerDraw,
  resign,
  sideOf,
  snapshot,
  type ActiveGame,
  type Awards,
} from '../services/games.js';

interface Sess {
  userId: number;
  username: string;
  role: 'admin' | 'player';
  token: string;
}

// Presence: userId -> (socketId -> is that tab actively being used?)
// A user counts as "online" only while at least one of their tabs is visible and recently used.
const online = new Map<number, Map<string, boolean>>();
let ioRef: Server | null = null;
type Log = { info: (obj: object, msg?: string) => void; warn?: (obj: object, msg?: string) => void };
let log: Log = { info: () => {} };
let lastActive = '';

/** Close every live socket that authenticated with this session token (used on logout). */
export function disconnectSession(token: string | null | undefined) {
  if (!token || !ioRef) return;
  for (const s of ioRef.of('/').sockets.values()) if ((s.data as Sess).token === token) s.disconnect(true);
}

/** Close every live socket for a user (used when an admin deactivates or deletes them). */
export function disconnectUser(userId: number) {
  if (!ioRef) return;
  for (const s of ioRef.of('/').sockets.values()) if ((s.data as Sess).userId === userId) s.disconnect(true);
}

/** Tell a user's open tabs their account changed (role…) so they refresh it without reloading. */
export function notifyAccountChanged(userId: number) {
  ioRef?.to(`user:${userId}`).emit('account:updated');
}

/** Users actively using the game right now (matches the "N online" count). */
export function onlineUserIds(): number[] {
  return activeIds();
}

// Chat flood control: at most RATE_MAX messages per RATE_WINDOW_MS per user.
const RATE_MAX = 8;
const RATE_WINDOW_MS = 10_000;
const sentAt = new Map<number, number[]>();
function allowChat(userId: number): boolean {
  const now = Date.now();
  const recent = (sentAt.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  const ok = recent.length < RATE_MAX;
  if (ok) recent.push(now);
  sentAt.set(userId, recent);
  return ok;
}

const MAX_TIMEOUT = 2 ** 31 - 1; // setTimeout limit (~24.8 days)
/** Drop the socket when its session token expires, so stale tabs don't stay "online" forever. */
function scheduleExpiry(socket: Socket, token: string) {
  const exp = (jwt.decode(token) as { exp?: number } | null)?.exp;
  if (!exp) return;
  const arm = () => {
    const ms = exp * 1000 - Date.now();
    if (ms <= 0) return void socket.disconnect(true);
    const t = setTimeout(arm, Math.min(ms, MAX_TIMEOUT));
    socket.once('disconnect', () => clearTimeout(t));
  };
  arm();
}

function activeIds(): number[] {
  return [...online.entries()].filter(([, tabs]) => [...tabs.values()].some(Boolean)).map(([id]) => id);
}
/** Users with any live connection (active or not): still reachable for challenges. */
function connectedIds(): number[] {
  return [...online.keys()];
}

function usernameOf(userId: number): string | null {
  return getDb().prepare('SELECT username FROM users WHERE id = ?').get<{ username: string }>(userId)?.username ?? null;
}

function pushPresence(io: Server, target?: string) {
  const list = activeIds()
    .map((id) => ({ id, username: usernameOf(id) }))
    .filter((u): u is { id: number; username: string } => !!u.username);
  const names = list.map((u) => u.username).sort().join(',');
  if (names !== lastActive) {
    lastActive = names;
    log.info({ active: list.map((u) => u.username), connected: connectedIds().map(usernameOf) }, 'presence changed');
  }
  (target ? io.to(target) : io.to('lobby')).emit('presence', { users: list });
}

/* ------------------------------------------------------------------ game plumbing */

const room = (id: number) => `game:${id}`;
const flagTimers = new Map<number, NodeJS.Timeout>();
const thinking = new Set<number>();

function announceAwards(io: Server, awards: Awards | undefined) {
  if (!awards) return;
  for (const [uid, slugs] of Object.entries(awards)) {
    for (const a of achievementInfo(slugs)) io.to(`user:${uid}`).emit('achievement', a);
  }
}

/** After any change that may have ended the game: tell both players the result and new ratings. */
function broadcastIfFinished(io: Server, ag: ActiveGame) {
  if (ag.status !== 'finished') return;
  clearFlag(ag.id);
  const db = getDb();
  const col = ratingColumnFor(ag.timeControl);
  const players: { id: number; ratingAfter: number | null; delta: number | null }[] = [];
  for (const id of [ag.brassId, ag.ironId]) {
    if (!id) continue;
    const r = db.prepare(`SELECT ${col} AS r FROM users WHERE id = ?`).get<{ r: number }>(id);
    const h = db.prepare('SELECT delta FROM ratings_history WHERE user_id = ? AND game_id = ?').get<{ delta: number }>(id, ag.id);
    players.push({ id, ratingAfter: h ? r?.r ?? null : null, delta: h?.delta ?? null });
  }
  io.to(room(ag.id)).emit('game:finished', { gameId: ag.id, result: ag.result, endReason: ag.endReason, players });
}

function clearFlag(id: number) {
  const t = flagTimers.get(id);
  if (t) clearTimeout(t);
  flagTimers.delete(id);
}

/** Arm a timer that ends the game the moment the side to move runs out of time. */
function armFlag(io: Server, ag: ActiveGame) {
  clearFlag(ag.id);
  const ms = msUntilFlag(ag);
  if (ms === null) return;
  flagTimers.set(
    ag.id,
    setTimeout(() => {
      flagTimers.delete(ag.id);
      const awards = checkFlag(ag.id);
      if (awards) {
        io.to(room(ag.id)).emit('game:state', snapshot(ag));
        announceAwards(io, awards);
        broadcastIfFinished(io, ag);
      } else if (ag.status === 'active') armFlag(io, ag); // fired a touch early: re-arm
    }, Math.min(ms + 50, MAX_TIMEOUT)),
  );
}

/** Let the Automaton think (on a worker thread) and play if it is its turn. */
function scheduleComputer(io: Server, ag: ActiveGame, delay = 550) {
  if (!computerToMove(ag) || thinking.has(ag.id)) return;
  thinking.add(ag.id);
  const fen = toFen(ag.pos);
  const startedAt = Date.now();
  think(fen, ag.computerLevel ?? 2)
    .then((path) => {
      // a natural pause, so its replies don't land instantly
      const wait = Math.max(0, delay - (Date.now() - startedAt));
      setTimeout(() => {
        thinking.delete(ag.id);
        if (!path || !computerToMove(ag) || toFen(ag.pos) !== fen) return;
        const res = makeMove(ag.id, null, path);
        if (res.ok && res.event) {
          io.to(room(ag.id)).emit('game:move', { gameId: ag.id, event: res.event, clocks: res.clockMs });
          armFlag(io, ag);
          broadcastIfFinished(io, ag);
          announceAwards(io, res.awards);
        }
      }, wait);
    })
    .catch((e) => {
      thinking.delete(ag.id);
      log.warn?.({ err: String(e), gameId: ag.id }, 'automaton failed to move');
    });
}

/** On boot: resume clocks and Automaton turns for games that were in progress. */
function resumeGames(io: Server) {
  for (const id of activeGameIds()) {
    const ag = loadGame(id);
    if (!ag || ag.status !== 'active') continue;
    armFlag(io, ag);
    scheduleComputer(io, ag, 1200);
  }
}

/* ------------------------------------------------------------------ connection */

export function initSocket(io: Server, logger?: Log) {
  ioRef = io;
  if (logger) log = logger;

  io.use((socket, next) => {
    const cookieToken = socket.handshake.headers.cookie
      ?.split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(config.cookieName + '='))
      ?.slice(config.cookieName.length + 1);
    const token = (socket.handshake.auth?.token as string) || (cookieToken ? decodeURIComponent(cookieToken) : undefined);
    const payload = token ? verifyToken(token) : null;
    if (!payload) return next(new Error('unauthorized'));
    const u = getDb().prepare('SELECT id, username, role FROM users WHERE id = ? AND is_active = 1').get<{ id: number; username: string; role: 'admin' | 'player' }>(payload.uid);
    if (!u) return next(new Error('unauthorized'));
    Object.assign(socket.data as Sess, { userId: u.id, username: u.username, role: u.role, token: token! });
    next();
  });

  resumeGames(io);

  io.on('connection', (socket: Socket) => {
    const sess = socket.data as Sess;
    const me = () => sess.userId;
    if (!online.has(sess.userId)) online.set(sess.userId, new Map());
    online.get(sess.userId)!.set(socket.id, false); // not counted until the tab reports it is in use
    socket.join('lobby');
    socket.join(`user:${sess.userId}`);
    // Re-subscribe to the player's games in progress: a reconnect is a brand-new socket.
    const mine = getDb().prepare("SELECT id FROM games WHERE status = 'active' AND (brass_id = ? OR iron_id = ?)").all<{ id: number }>(sess.userId, sess.userId);
    for (const g of mine) socket.join(room(g.id));
    scheduleExpiry(socket, sess.token);
    socket.emit('session', { userId: sess.userId, username: sess.username });
    pushPresence(io, socket.id);

    socket.on('presence:state', (payload: { active?: boolean }) => {
      const tabs = online.get(sess.userId);
      if (!tabs || !tabs.has(socket.id)) return;
      const activeNow = !!payload?.active;
      if (tabs.get(socket.id) === activeNow) return;
      tabs.set(socket.id, activeNow);
      pushPresence(io);
    });

    type Ack = (r: { ok: boolean; error?: string; gameId?: number }) => void;

    socket.on('game:create', (payload: { opponentId?: number; vsComputer?: boolean; computerLevel?: number; timeControl?: TimeControl; rated?: boolean }, ack?: Ack) => {
      try {
        const tc: TimeControl = payload?.timeControl && payload.timeControl in TIME_CONTROLS ? payload.timeControl : 'blitz';
        if (payload?.vsComputer) {
          const level = ([1, 2, 3, 4].includes(Number(payload.computerLevel)) ? Number(payload.computerLevel) : 2) as EngineLevel;
          const id = createGame({ brassId: me(), ironId: null, timeControl: tc, rated: false, vsComputer: true, computerLevel: level });
          socket.join(room(id));
          ack?.({ ok: true, gameId: id });
          return;
        }
        const opp = Number(payload?.opponentId);
        if (!opp || opp === me()) return ack?.({ ok: false, error: 'Pick someone to challenge.' });
        if (!connectedIds().includes(opp)) return ack?.({ ok: false, error: 'That player is offline right now.' });
        const id = createGame({ brassId: me(), ironId: opp, timeControl: tc, rated: payload.rated !== false, vsComputer: false });
        socket.join(room(id));
        ack?.({ ok: true, gameId: id });
        io.to(`user:${opp}`).emit('game:invite', { gameId: id, from: sess.username, timeControl: tc, rated: payload.rated !== false });
      } catch (e: any) {
        ack?.({ ok: false, error: e?.message || 'Could not start the game.' });
      }
    });

    socket.on('game:acceptInvite', (payload: { gameId: number }) => {
      const ag = loadGame(Number(payload?.gameId));
      if (!ag || ag.ironId !== me() || ag.status !== 'active') return void socket.emit('error', { message: 'That challenge is no longer open.' });
      socket.join(room(ag.id));
      io.to(room(ag.id)).emit('game:state', snapshot(ag));
      io.to(`user:${ag.brassId}`).emit('game:accepted', { gameId: ag.id, by: sess.username });
    });

    socket.on('game:declineInvite', (payload: { gameId: number }) => {
      const ag = loadGame(Number(payload?.gameId));
      if (!ag || ag.ironId !== me() || ag.status !== 'active' || ag.moveRecords.length > 0) return;
      abandonGame(ag.id);
      io.to(`user:${ag.brassId}`).emit('game:declined', { gameId: ag.id, by: sess.username });
      io.to(room(ag.id)).emit('game:state', snapshot(ag));
      broadcastIfFinished(io, ag);
    });

    socket.on('game:join', (payload: { gameId: number }) => {
      const ag = loadGame(Number(payload?.gameId));
      if (!ag) return void socket.emit('error', { message: 'Game not found.', gameId: Number(payload?.gameId) });
      const isPlayer = sideOf(ag, me()) !== null;
      if (!isPlayer && sess.role !== 'admin') return void socket.emit('error', { message: 'That game is private.', gameId: ag.id });
      socket.join(room(ag.id));
      socket.emit('game:state', snapshot(ag));
      if (isPlayer) socket.to(room(ag.id)).emit('game:player-joined', { gameId: ag.id, userId: me() });
      armFlag(io, ag);
      scheduleComputer(io, ag); // e.g. the server restarted while the Automaton was to move
    });

    socket.on('game:move', (payload: { gameId: number; path: number[] }, ack?: (r: { ok: boolean; error?: string }) => void) => {
      const ag = loadGame(Number(payload?.gameId));
      if (!ag) return ack?.({ ok: false, error: 'game not found' });
      socket.join(room(ag.id));
      const res = makeMove(ag.id, me(), Array.isArray(payload?.path) ? payload.path : []);
      if (!res.ok) {
        if (res.finished) {
          io.to(room(ag.id)).emit('game:state', snapshot(ag));
          broadcastIfFinished(io, ag);
          announceAwards(io, res.awards);
        }
        socket.emit('error', { message: res.error, gameId: ag.id });
        return ack?.({ ok: false, error: res.error });
      }
      ack?.({ ok: true });
      io.to(room(ag.id)).emit('game:move', { gameId: ag.id, event: res.event, clocks: res.clockMs });
      armFlag(io, ag);
      broadcastIfFinished(io, ag);
      announceAwards(io, res.awards);
      scheduleComputer(io, ag);
    });

    socket.on('game:hint', (payload: { gameId: number }, ack?: (r: { ok: boolean; error?: string; path?: number[]; notation?: string }) => void) => {
      const ag = loadGame(Number(payload?.gameId));
      if (!ag || ag.status !== 'active') return ack?.({ ok: false, error: 'The game is over.' });
      if (!ag.vsComputer) return ack?.({ ok: false, error: 'Hints are only available against the Automaton.' });
      if (sideOf(ag, me()) !== ag.pos.turn) return ack?.({ ok: false, error: "It isn't your turn." });
      hint(toFen(ag.pos))
        .then((h) => ack?.(h ? { ok: true, path: h.move.path, notation: h.notation } : { ok: false, error: 'No moves available.' }))
        .catch(() => ack?.({ ok: false, error: 'The Automaton is busy. Try again.' }));
    });

    socket.on('game:resign', (payload: { gameId: number }) => {
      const id = Number(payload?.gameId);
      const r = resign(id, me());
      const ag = getActive(id);
      if (!r.ok || !ag) return;
      io.to(room(id)).emit('game:state', snapshot(ag));
      broadcastIfFinished(io, ag);
      announceAwards(io, r.awards);
    });

    socket.on('game:draw:offer', (payload: { gameId: number }) => {
      const id = Number(payload?.gameId);
      const r = offerDraw(id, me());
      if (!r.ok) return void socket.emit('error', { message: r.error });
      socket.to(room(id)).emit('game:draw:offered', { gameId: id, by: me(), byName: sess.username });
    });

    socket.on('game:draw:decline', (payload: { gameId: number }) => {
      const id = Number(payload?.gameId);
      const ag = getActive(id);
      if (!ag || !sideOf(ag, me()) || !ag.drawOfferBy || ag.drawOfferBy === sideOf(ag, me())) return;
      ag.drawOfferBy = null;
      socket.to(room(id)).emit('game:draw:declined', { gameId: id, byName: sess.username });
    });

    socket.on('game:draw:accept', (payload: { gameId: number }) => {
      const id = Number(payload?.gameId);
      const r = acceptDraw(id, me());
      const ag = getActive(id);
      if (!r.ok || !ag) return void socket.emit('error', { message: r.error });
      io.to(room(id)).emit('game:state', snapshot(ag));
      broadcastIfFinished(io, ag);
      announceAwards(io, r.awards);
    });

    socket.on('game:rematch:offer', (payload: { gameId: number }) => {
      const id = Number(payload?.gameId);
      const ag = loadGame(id);
      if (!ag || ag.status !== 'finished' || !sideOf(ag, me())) return;
      socket.to(room(id)).emit('game:rematch:offered', { gameId: id, by: me(), byName: sess.username });
    });

    socket.on('game:rematch:accept', (payload: { gameId: number }) => {
      const ag = loadGame(Number(payload?.gameId));
      if (!ag || ag.status !== 'finished' || !ag.brassId || !ag.ironId || !sideOf(ag, me())) return;
      // swap sides: last game's Iron player opens this time
      const id = createGame({ brassId: ag.ironId, ironId: ag.brassId, timeControl: ag.timeControl, rated: ag.rated, vsComputer: false });
      io.to(`user:${ag.brassId}`).emit('game:rematch', { gameId: id });
      io.to(`user:${ag.ironId}`).emit('game:rematch', { gameId: id });
    });

    // In-match chat: only the two players of that game.
    socket.on('chat:send', (payload: { gameId: number; text: string }) => {
      const text = String(payload?.text ?? '').slice(0, MAX_LEN);
      if (!text.trim()) return;
      const ag = loadGame(Number(payload?.gameId));
      if (!ag || !sideOf(ag, me()) || !allowChat(me())) return;
      io.to(room(ag.id)).emit('chat', { gameId: ag.id, from: me(), name: sess.username, text, at: Date.now() });
    });

    // ---- Lobby chat: the group "workshop" room and 1-on-1 direct messages ----
    type ChatAck = (r: { ok: boolean; error?: string; message?: unknown }) => void;
    const cleanText = (raw: unknown) => String(raw ?? '').replace(/\s+$/u, '').slice(0, MAX_LEN);

    socket.on('chat:hall:send', (payload: { text?: string }, ack?: ChatAck) => {
      const text = cleanText(payload?.text);
      if (!text.trim()) return ack?.({ ok: false, error: 'Message is empty.' });
      if (!allowChat(me())) return ack?.({ ok: false, error: "You're sending messages too quickly. Wait a moment." });
      const msg = saveMessage(HALL, me(), null, text);
      io.to('lobby').emit('chat:hall', msg);
      ack?.({ ok: true, message: msg });
    });

    socket.on('chat:dm:send', (payload: { to?: number; text?: string }, ack?: ChatAck) => {
      const to = Number(payload?.to);
      const text = cleanText(payload?.text);
      if (!to || to === me()) return ack?.({ ok: false, error: 'Pick someone to message.' });
      if (!text.trim()) return ack?.({ ok: false, error: 'Message is empty.' });
      const target = getDb().prepare('SELECT id, is_active FROM users WHERE id = ?').get<{ id: number; is_active: number }>(to);
      if (!target || !target.is_active) return ack?.({ ok: false, error: 'That player is not available.' });
      if (!allowChat(me())) return ack?.({ ok: false, error: "You're sending messages too quickly. Wait a moment." });
      const msg = saveMessage(dmChannel(me(), to), me(), to, text);
      io.to(`user:${to}`).to(`user:${me()}`).emit('chat:dm', msg);
      ack?.({ ok: true, message: msg });
    });

    // rooms are still known while 'disconnecting' (they are already empty by 'disconnect')
    socket.on('disconnecting', () => {
      for (const r of socket.rooms) if (String(r).startsWith('game:')) socket.to(r).emit('game:player-left', { userId: sess.userId });
    });

    socket.on('disconnect', () => {
      const set = online.get(sess.userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) online.delete(sess.userId);
      }
      pushPresence(io);
    });
  });
}

