import { create } from 'zustand';
import { api, errorMessage } from '../services/api';

export interface AssistantEntry {
  id: number;
  question: string;
  answer: string | null;
  error: string | null;
}

interface AssistantState {
  entries: AssistantEntry[];
  readsAloud: boolean;
  setReadsAloud: (readsAloud: boolean) => void;
  ask: (question: string) => Promise<{ id: number; answer: string } | null>;
  retry: (id: number) => Promise<void>;
  clear: () => void;
}

let nextId = 1;

export const useAssistantStore = create<AssistantState>((set, get) => {
  const update = (id: number, changes: Partial<AssistantEntry>) =>
    set((state) => ({
      entries: state.entries.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)),
    }));

  async function fetchAnswer(id: number, question: string): Promise<string | null> {
    try {
      const { answer } = await api<{ answer: string }>('/matches/demo/ask', 'POST', { question });
      update(id, { answer });
      return answer;
    } catch (error) {
      update(id, { error: errorMessage(error) });
      return null;
    }
  }

  return {
    entries: [],
    readsAloud: false,
    setReadsAloud: (readsAloud) => set({ readsAloud }),
    ask: async (question) => {
      const id = nextId++;
      const entry = { id, question, answer: null, error: null };
      set((state) => ({ entries: [...state.entries, entry].slice(-30) }));
      const answer = await fetchAnswer(id, question);
      return answer ? { id, answer } : null;
    },
    retry: async (id) => {
      const entry = get().entries.find((item) => item.id === id);
      if (!entry) return;
      update(id, { error: null });
      await fetchAnswer(id, entry.question);
    },
    clear: () => set({ entries: [] }),
  };
});
