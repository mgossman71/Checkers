import { getDb } from '../db/client.js';

/** Lobby chat storage: one 'hall' room (the Workshop) for everyone plus 1-on-1 direct messages. */

export const HALL = 'hall';
export const MAX_LEN = 500;
const PAGE = 100;

export interface ChatMessage {
  id: number;
  channel: string;
  from: { id: number; username: string };
  to: number | null;
  text: string;
  at: string; // ISO timestamp (UTC)
}

export function dmChannel(a: number, b: number): string {
  return `dm:${Math.min(a, b)}:${Math.max(a, b)}`;
}

/** The other participant of a DM channel, from `me`'s point of view. */
export function dmPartner(channel: string, me: number): number | null {
  const m = /^dm:(\d+):(\d+)$/.exec(channel);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === me) return b;
  if (b === me) return a;
  return null;
}

interface Row {
  id: number;
  channel: string;
  sender_id: number;
  recipient_id: number | null;
  body: string;
  created_at: string;
  username: string;
}

const toMsg = (r: Row): ChatMessage => ({
  id: r.id,
  channel: r.channel,
  from: { id: r.sender_id, username: r.username },
  to: r.recipient_id,
  text: r.body,
  at: r.created_at.replace(' ', 'T') + 'Z',
});

const ONE = 'SELECT m.*, u.username FROM chat_messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?';

export function saveMessage(channel: string, senderId: number, recipientId: number | null, text: string): ChatMessage {
  const db = getDb();
  const id = db.prepare('INSERT INTO chat_messages (channel, sender_id, recipient_id, body) VALUES (?, ?, ?, ?)').run(channel, senderId, recipientId, text).lastInsertRowid;
  markRead(senderId, channel, id); // your own message counts as read
  return toMsg(db.prepare(ONE).get<Row>(id)!);
}

/** Most recent messages in a channel (oldest first), optionally before a message id for paging. */
export function history(channel: string, beforeId?: number): ChatMessage[] {
  const rows = getDb()
    .prepare(
      `SELECT m.*, u.username FROM chat_messages m JOIN users u ON u.id = m.sender_id
       WHERE m.channel = ? AND (? IS NULL OR m.id < ?)
       ORDER BY m.id DESC LIMIT ${PAGE}`,
    )
    .all<Row>(channel, beforeId ?? null, beforeId ?? null);
  return rows.reverse().map(toMsg);
}

export function markRead(userId: number, channel: string, lastId: number) {
  getDb()
    .prepare(
      `INSERT INTO chat_reads (user_id, channel, last_read_id) VALUES (?, ?, ?)
       ON CONFLICT(user_id, channel) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`,
    )
    .run(userId, channel, lastId);
}

/** Hall unread count + every DM thread the user is part of, newest first, with unread counts. */
export function overview(userId: number) {
  const db = getDb();
  const lastRead = (channel: string) =>
    db.prepare('SELECT last_read_id AS r FROM chat_reads WHERE user_id = ? AND channel = ?').get<{ r: number }>(userId, channel)?.r ?? 0;
  const unreadIn = (channel: string) =>
    db.prepare('SELECT COUNT(*) AS c FROM chat_messages WHERE channel = ? AND id > ? AND sender_id <> ?').get<{ c: number }>(channel, lastRead(channel), userId)!.c;

  const threads = db
    .prepare(
      `SELECT channel, MAX(id) AS last_id FROM chat_messages
       WHERE channel LIKE 'dm:%' AND (sender_id = ? OR recipient_id = ?)
       GROUP BY channel ORDER BY last_id DESC`,
    )
    .all<{ channel: string; last_id: number }>(userId, userId);

  const conversations = threads
    .map((t) => {
      const partnerId = dmPartner(t.channel, userId);
      if (partnerId == null) return null;
      const partner = db.prepare('SELECT id, username, is_active FROM users WHERE id = ?').get<{ id: number; username: string; is_active: number }>(partnerId);
      if (!partner) return null;
      return {
        user: { id: partner.id, username: partner.username, isActive: !!partner.is_active },
        last: toMsg(db.prepare(ONE).get<Row>(t.last_id)!),
        unread: unreadIn(t.channel),
      };
    })
    .filter(Boolean);

  return { hallUnread: unreadIn(HALL), conversations };
}
