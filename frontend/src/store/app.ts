import { create } from 'zustand';

export interface Toast {
  id: number;
  title: string;
  message?: string;
  icon?: string;
  kind: 'info' | 'success' | 'error' | 'achievement';
}

export interface IncomingInvite {
  gameId: number;
  from: string;
  timeControl: string;
  rated: boolean;
}

interface AppState {
  online: { id: number; username: string }[];
  invite: IncomingInvite | null;
  toasts: Toast[];
  setOnline: (users: { id: number; username: string }[]) => void;
  setInvite: (invite: IncomingInvite | null) => void;
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useApp = create<AppState>((set) => ({
  online: [],
  invite: null,
  toasts: [],
  setOnline: (users) => set({ online: users }),
  setInvite: (invite) => set({ invite }),
  pushToast: (t) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.kind === 'achievement' ? 6500 : 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
