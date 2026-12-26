import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import type { ChatMessage } from '../lib/api';
import { getSocket, subscribeSocket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { useApp } from '../store/app';
import { useAuth } from '../store/auth';
import { dmChannel, useChat } from '../store/chat';
import { ArrowLeft, ChatBubble, Send, X } from './icons';

/**
 * Lobby chat: a dock in the corner with the group "Workshop" room and 1-on-1 direct messages.
 * Hidden during a match (games have their own chat) but keeps counting unread messages.
 */
export function ChatDock() {
  const me = useAuth((s) => s.user);
  const online = useApp((s) => s.online);
  const pushToast = useApp((s) => s.pushToast);
  const location = useLocation();
  const inMatch = location.pathname.startsWith('/game/');
  const socket = useSyncExternalStore(subscribeSocket, getSocket);
  const chat = useChat();
  const { open, view } = chat;

  // keep a ref of what is on screen so socket handlers don't go stale
  const visibleRef = useRef<{ channel: string | null }>({ channel: null });
  visibleRef.current.channel =
    open && !inMatch && document.visibilityState === 'visible'
      ? view.kind === 'hall'
        ? 'hall'
        : view.kind === 'dm' && me
          ? dmChannel(me.id, view.userId)
          : null
      : null;

  useEffect(() => {
    if (me) chat.refreshOverview();
    else chat.reset();
  }, [me?.id]);

  useEffect(() => {
    if (!socket || !me) return;
    const onMsg = (msg: ChatMessage) => {
      const visible = visibleRef.current.channel === msg.channel;
      useChat.getState().receive(msg, me.id, visible);
      if (msg.from.id === me.id || visible) return;
      if (msg.channel !== 'hall' && !inMatchRef.current) {
        sfx.notify();
        pushToast({ title: `Message from ${msg.from.username}`, message: msg.text.length > 90 ? msg.text.slice(0, 90) + '…' : msg.text, kind: 'info' });
      }
    };
    // after a reconnect, catch up on anything missed
    const onConnect = () => useChat.getState().refreshOverview();
    socket.on('chat:hall', onMsg);
    socket.on('chat:dm', onMsg);
    socket.on('connect', onConnect);
    return () => {
      socket.off('chat:hall', onMsg);
      socket.off('chat:dm', onMsg);
      socket.off('connect', onConnect);
    };
  }, [socket, me?.id]);
  const inMatchRef = useRef(inMatch);
  inMatchRef.current = inMatch;

  const dmUnread = useMemo(() => Object.values(chat.unread).reduce((a, b) => a + b, 0), [chat.unread]);
  const totalUnread = dmUnread + chat.hallUnread;

  if (!me || inMatch) return null;

  return (
    <div className={`chat-dock ${open ? 'is-open' : ''}`}>
      {open && (
        <div className="chat-panel card no-frame animate-pop-in" role="dialog" aria-label="Chat">
          <div className="flex items-center gap-1 border-b border-line px-2 py-2">
            {view.kind === 'dm' ? (
              <>
                <button className="btn btn-ghost !p-1.5" onClick={() => chat.show({ kind: 'inbox' })} aria-label="Back to messages">
                  <ArrowLeft width={16} height={16} />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-ink">{view.username}</div>
                  <div className="text-[11px] text-muted">{online.some((u) => u.id === view.userId) ? '● online' : 'offline · they will see it later'}</div>
                </div>
              </>
            ) : (
              <div className="flex flex-1 gap-1">
                <TabButton active={view.kind === 'hall'} onClick={() => chat.show({ kind: 'hall' })} badge={chat.hallUnread}>
                  Workshop
                </TabButton>
                <TabButton active={view.kind === 'inbox'} onClick={() => chat.show({ kind: 'inbox' })} badge={dmUnread}>
                  Messages
                </TabButton>
              </div>
            )}
            <button className="btn btn-ghost !p-1.5" onClick={() => chat.setOpen(false)} aria-label="Close chat">
              <X width={16} height={16} />
            </button>
          </div>

          {view.kind === 'hall' && <HallView />}
          {view.kind === 'inbox' && <Inbox />}
          {view.kind === 'dm' && <DmView userId={view.userId} />}
        </div>
      )}

      <button className="chat-fab" onClick={() => chat.setOpen(!open)} aria-label={open ? 'Close chat' : 'Open chat'}>
        <ChatBubble width={20} height={20} />
        <span className="font-display text-[12px] uppercase tracking-[0.1em]">Chat</span>
        {totalUnread > 0 && !open && <span className="chat-badge">{totalUnread > 99 ? '99+' : totalUnread}</span>}
      </button>
    </div>
  );
}

function TabButton({ active, onClick, badge, children }: { active: boolean; onClick: () => void; badge: number; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`relative flex-1 rounded-[5px] px-3 py-1.5 font-display text-[12px] uppercase tracking-[0.1em] transition-colors ${
        active ? 'bg-green text-[#2a1a08]' : 'text-muted hover:bg-paper2 hover:text-ink'
      }`}
    >
      {children}
      {badge > 0 && !active && <span className="chat-badge !static ml-1.5 align-middle">{badge}</span>}
    </button>
  );
}

function HallView() {
  const me = useAuth((s) => s.user)!;
  const online = useApp((s) => s.online);
  const { hall, hallLoaded, loadHall, markSeen } = useChat();
  useEffect(() => {
    if (!hallLoaded) loadHall().catch(() => {});
  }, [hallLoaded]);
  useEffect(() => {
    const last = hall[hall.length - 1];
    if (last) markSeen('hall', last.id);
  }, [hall.length]);
  return (
    <>
      <div className="border-b border-line/60 px-3 py-1.5 text-[11px] text-muted">
        {online.length} in the workshop now: {online.map((u) => (u.id === me.id ? 'you' : u.username)).join(', ') || 'just you'}
      </div>
      <MessageList messages={hall} myId={me.id} showNames empty="No messages yet. Say hello to the workshop!" loading={!hallLoaded} />
      <Composer placeholder="Message the whole workshop…" send={(text) => emit('chat:hall:send', { text })} />
    </>
  );
}

function Inbox() {
  const me = useAuth((s) => s.user)!;
  const online = useApp((s) => s.online);
  const { conversations, unread, show } = useChat();
  const others = online.filter((u) => u.id !== me.id);
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="px-3 pt-3">
        <div className="field-label mb-2">Online now</div>
        {others.length === 0 ? (
          <div className="pb-2 text-sm text-muted">No one else is online right now.</div>
        ) : (
          <div className="flex flex-wrap gap-1.5 pb-2">
            {others.map((u) => (
              <button key={u.id} className="pill hover:border-green/60 hover:text-ink" onClick={() => show({ kind: 'dm', userId: u.id, username: u.username })}>
                <span className="text-win">●</span> {u.username}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="px-3 pt-2">
        <div className="field-label mb-1">Conversations</div>
      </div>
      {conversations.length === 0 ? (
        <div className="px-3 py-2 text-sm text-muted">No conversations yet. Pick someone above to start one.</div>
      ) : (
        <ul>
          {conversations.map((c) => {
            const isOnline = online.some((u) => u.id === c.user.id);
            const n = unread[c.user.id] ?? 0;
            return (
              <li key={c.user.id}>
                <button
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-paper2"
                  onClick={() => show({ kind: 'dm', userId: c.user.id, username: c.user.username })}
                >
                  <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper2 font-display text-ink">
                    {c.user.username[0]?.toUpperCase()}
                    {isOnline && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface bg-win" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`truncate ${n ? 'font-semibold text-ink' : 'text-ink2'}`}>{c.user.username}</span>
                      <span className="shrink-0 text-[11px] text-muted">{formatTime(c.last.at)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${n ? 'text-ink' : 'text-muted'}`}>
                        {c.last.from.id === me.id ? 'You: ' : ''}
                        {c.last.text}
                      </span>
                      {n > 0 && <span className="chat-badge !static">{n}</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function DmView({ userId }: { userId: number }) {
  const me = useAuth((s) => s.user)!;
  const { dms, loadDm, markSeen } = useChat();
  const messages = dms[userId];
  useEffect(() => {
    loadDm(userId).catch(() => {});
  }, [userId]);
  useEffect(() => {
    const last = messages?.[messages.length - 1];
    if (last) markSeen(last.channel, last.id, userId);
  }, [messages?.length, userId]);
  return (
    <>
      <MessageList messages={messages ?? []} myId={me.id} empty="No messages yet. Say hi!" loading={!messages} />
      <Composer placeholder="Write a message…" send={(text) => emit('chat:dm:send', { to: userId, text })} />
    </>
  );
}

function MessageList({ messages, myId, showNames = false, empty, loading }: { messages: ChatMessage[]; myId: number; showNames?: boolean; empty: string; loading: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  return (
    <div
      ref={ref}
      className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; // only auto-scroll when already at the bottom
      }}
    >
      {loading && <div className="text-sm text-muted">Loading…</div>}
      {!loading && messages.length === 0 && <div className="pt-6 text-center text-sm text-muted">{empty}</div>}
      {messages.map((m, i) => {
        const mine = m.from.id === myId;
        const prev = messages[i - 1];
        const grouped = prev && prev.from.id === m.from.id && new Date(m.at).getTime() - new Date(prev.at).getTime() < 3 * 60_000;
        return (
          <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'} ${grouped ? '' : 'pt-1.5'}`}>
            {!grouped && (
              <div className="mb-0.5 px-1 text-[11px] text-muted">
                {showNames && !mine && <span className="mr-1.5 font-semibold text-ochre">{m.from.username}</span>}
                {formatTime(m.at)}
              </div>
            )}
            <div
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-[10px] px-3 py-1.5 text-sm leading-snug ${
                mine ? 'rounded-br-[3px] bg-green-soft text-ink' : 'rounded-bl-[3px] border border-line bg-paper2 text-ink2'
              }`}
            >
              {m.text}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Composer({ placeholder, send }: { placeholder: string; send: (text: string) => Promise<{ ok: boolean; error?: string }> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    const r = await send(text);
    setBusy(false);
    if (r.ok) setText('');
    else setError(r.error || 'Message not sent.');
  }
  return (
    <form onSubmit={submit} className="border-t border-line p-2">
      {error && <div className="mb-1.5 px-1 text-xs text-clay">{error}</div>}
      <div className="flex items-end gap-2">
        <textarea
          className="input !py-2 max-h-28 min-h-[40px] resize-none"
          rows={1}
          value={text}
          maxLength={500}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button className="btn btn-primary !px-3 !py-2" disabled={busy || !text.trim()} aria-label="Send">
          <Send width={15} height={15} />
        </button>
      </div>
    </form>
  );
}

function emit(event: string, payload: unknown): Promise<{ ok: boolean; error?: string }> {
  const s = getSocket();
  if (!s) return Promise.resolve({ ok: false, error: 'Not connected.' });
  return new Promise((resolve) => {
    s.timeout(6000).emit(event, payload, (err: Error | null, res?: { ok: boolean; error?: string }) => {
      if (err) resolve({ ok: false, error: 'Not sent: connection problem. Try again.' });
      else resolve(res ?? { ok: false });
    });
  });
}

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}
