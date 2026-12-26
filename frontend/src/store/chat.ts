import { create } from 'zustand';
import { api, type ChatConversation, type ChatMessage } from '../lib/api';

/** Lobby chat state: the group "hall" room plus 1-on-1 direct-message threads. */

export type ChatView = { kind: 'hall' } | { kind: 'inbox' } | { kind: 'dm'; userId: number; username: string };

interface ChatState {
  open: boolean;
  view: ChatView;
  hall: ChatMessage[];
  hallLoaded: boolean;
  hallUnread: number;
  dms: Record<number, ChatMessage[]>;
  conversations: ChatConversation[];
  /** user id → unread count (kept in sync with conversations) */
  unread: Record<number, number>;

  setOpen: (open: boolean) => void;
  show: (view: ChatView) => void;
  refreshOverview: () => Promise<void>;
  loadHall: () => Promise<void>;
  loadDm: (userId: number) => Promise<void>;
  receive: (msg: ChatMessage, myId: number, visible: boolean) => void;
  markSeen: (channel: string, lastId: number, userId?: number) => void;
  reset: () => void;
}

const initial = {
  open: false,
  view: { kind: 'hall' } as ChatView,
  hall: [],
  hallLoaded: false,
  hallUnread: 0,
  dms: {},
  conversations: [],
  unread: {},
};

const dedupe = (list: ChatMessage[]) => {
  const seen = new Set<number>();
  return list.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true))).sort((a, b) => a.id - b.id);
};

export const useChat = create<ChatState>((set, get) => ({
  ...initial,

  setOpen: (open) => set({ open }),
  show: (view) => set({ view, open: true }),

  refreshOverview: async () => {
    try {
      const o = await api.chatOverview();
      set({
        hallUnread: o.hallUnread,
        conversations: o.conversations,
        unread: Object.fromEntries(o.conversations.map((c) => [c.user.id, c.unread])),
      });
    } catch {
      /* signed out */
    }
  },

  loadHall: async () => {
    const { messages } = await api.chatHall();
    set((s) => ({ hall: dedupe([...messages, ...s.hall]), hallLoaded: true }));
  },

  loadDm: async (userId) => {
    const { messages } = await api.chatDm(userId);
    set((s) => ({ dms: { ...s.dms, [userId]: dedupe([...messages, ...(s.dms[userId] ?? [])]) } }));
  },

  receive: (msg, myId, visible) => {
    if (msg.channel === 'hall') {
      set((s) => ({
        hall: s.hallLoaded ? dedupe([...s.hall, msg]) : s.hall,
        hallUnread: visible || msg.from.id === myId ? s.hallUnread : s.hallUnread + 1,
      }));
      if (visible) get().markSeen('hall', msg.id);
      return;
    }
    const partner = msg.from.id === myId ? msg.to! : msg.from.id;
    const partnerName = msg.from.id === myId ? get().conversations.find((c) => c.user.id === partner)?.user.username ?? '' : msg.from.username;
    set((s) => {
      const existing = s.conversations.find((c) => c.user.id === partner);
      const unread = visible || msg.from.id === myId ? s.unread[partner] ?? 0 : (s.unread[partner] ?? 0) + 1;
      const convo: ChatConversation = existing
        ? { ...existing, last: msg, unread }
        : { user: { id: partner, username: partnerName, isActive: true }, last: msg, unread };
      return {
        dms: s.dms[partner] ? { ...s.dms, [partner]: dedupe([...s.dms[partner], msg]) } : s.dms,
        conversations: [convo, ...s.conversations.filter((c) => c.user.id !== partner)],
        unread: { ...s.unread, [partner]: unread },
      };
    });
    if (visible) get().markSeen(msg.channel, msg.id, partner);
  },

  markSeen: (channel, lastId, userId) => {
    if (channel === 'hall') set({ hallUnread: 0 });
    else if (userId != null)
      set((s) => ({
        unread: { ...s.unread, [userId]: 0 },
        conversations: s.conversations.map((c) => (c.user.id === userId ? { ...c, unread: 0 } : c)),
      }));
    api.chatRead(channel, lastId).catch(() => {});
  },

  reset: () => set({ ...initial }),
}));

export function dmChannel(a: number, b: number) {
  return `dm:${Math.min(a, b)}:${Math.max(a, b)}`;
}
