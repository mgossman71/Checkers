import { create } from 'zustand';
import { api, type PublicUser } from '../lib/api';
import { useApp } from './app';
import { connectSocket, disconnectSocket, reconnectSocket } from '../lib/socket';

type Status = 'loading' | 'authed' | 'anon';

interface AuthState {
  user: PublicUser | null;
  status: Status;
  bootstrap: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, inviteCode?: string) => Promise<void>;
  setup: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: PublicUser) => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  status: 'loading',
  bootstrap: async () => {
    try {
      const { user } = await api.me();
      set({ user, status: 'authed' });
      connectSocket();
    } catch {
      set({ user: null, status: 'anon' });
    }
  },
  login: async (username, password) => {
    const { user } = await api.login(username, password);
    set({ user, status: 'authed' });
    reconnectSocket(); // never reuse a socket that authenticated as someone else
  },
  register: async (username, email, password, inviteCode) => {
    const { user } = await api.register(username, email, password, inviteCode);
    set({ user, status: 'authed' });
    reconnectSocket();
  },
  setup: async (username, email, password) => {
    const { user } = await api.setup(username, email, password);
    set({ user, status: 'authed' });
    reconnectSocket();
  },
  setUser: (user) => set({ user }),
  logout: async () => {
    try {
      await api.logout();
    } finally {
      // even if the request fails, stop appearing online from this tab
      disconnectSocket();
      useApp.getState().setOnline([]);
      set({ user: null, status: 'anon' });
    }
  },
}));
