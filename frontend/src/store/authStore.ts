import { create } from 'zustand';
import type { UserView } from '../../../shared/types';
import {
  api,
  type AuthResponse,
  onSessionLoss,
  refreshSession,
  setAccessToken,
} from '../services/api';

export type AuthDialog = 'login' | 'signup' | null;

interface AuthState {
  user: UserView | null;
  isReady: boolean;
  dialog: AuthDialog;
  openDialog: (dialog: AuthDialog) => void;
  restore: () => Promise<void>;
  authenticate: (mode: 'login' | 'signup', input: object) => Promise<UserView>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isReady: false,
  dialog: null,
  openDialog: (dialog) => set({ dialog }),
  restore: async () => {
    const session = await refreshSession().catch(() => null);
    set({ user: session?.user ?? null, isReady: true });
  },
  authenticate: async (mode, input) => {
    const { token, user } = await api<AuthResponse>(`/auth/${mode}`, 'POST', input);
    setAccessToken(token);
    set({ user, dialog: null });
    return user;
  },
  logout: async () => {
    await api('/auth/logout', 'POST');
    setAccessToken(null);
    set({ user: null });
  },
}));

onSessionLoss(() => useAuthStore.setState({ user: null }));
