import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Subscribe to the socket instance being replaced (login, logout, account switch). */
export function subscribeSocket(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function connectSocket(): Socket {
  if (socket) return socket;
  // Same-origin WebSocket; the httpOnly session cookie authenticates the handshake.
  socket = io({ path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
  changed();
  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

/** Open a brand-new socket, e.g. after login, so it authenticates with the current session. */
export function reconnectSocket(): Socket {
  disconnectSocket();
  return connectSocket();
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    changed();
  }
}
