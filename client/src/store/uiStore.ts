import { create } from 'zustand';

export type Theme = 'dark' | 'light';
export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  tone: ToastTone;
  text: string;
}

interface UiState {
  theme: Theme;
  toasts: Toast[];
  unreadChat: number;
  announcement: string;
  toggleTheme: () => void;
  showToast: (text: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
  setUnreadChat: (update: (count: number) => number) => void;
  announce: (text: string) => void;
}

const THEME_KEY = 'krikbuzz-theme';
const TOAST_DURATION_MS = 4500;
let nextToastId = 1;

export const useUiStore = create<UiState>((set, get) => ({
  theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  toasts: [],
  unreadChat: 0,
  announcement: '',
  toggleTheme: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
    set({ theme });
  },
  showToast: (text, tone = 'info') => {
    const id = nextToastId++;
    set((state) => ({ toasts: [...state.toasts.slice(-2), { id, tone, text }] }));
    setTimeout(() => get().dismissToast(id), TOAST_DURATION_MS);
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
  setUnreadChat: (update) => set((state) => ({ unreadChat: update(state.unreadChat) })),
  announce: (announcement) => set({ announcement }),
}));
