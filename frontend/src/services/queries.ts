import {
  type InfiniteData,
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  ChatMessageView,
  InningsSummaryView,
  LeaderboardRow,
  PredictionBucket,
  PredictionTarget,
  PredictionView,
} from '../../../shared/types';
import { useAuthStore } from '../store/authStore';
import { api } from './api';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 2, refetchOnWindowFocus: false } },
});

interface ChatPage {
  messages: ChatMessageView[];
  hasMore: boolean;
}

export interface MyPredictions {
  predictions: PredictionView[];
  standing: LeaderboardRow | null;
}

const keys = {
  leaderboard: ['leaderboard'],
  chat: ['chat'],
  summaries: ['summaries'],
  predictions: ['predictions'],
};

export function useLeaderboard() {
  return useQuery({
    queryKey: keys.leaderboard,
    queryFn: () => api<{ leaderboard: LeaderboardRow[] }>('/matches/demo/leaderboard'),
    select: (data) => data.leaderboard,
  });
}

export function useMyPredictions() {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery({
    queryKey: [...keys.predictions, userId],
    queryFn: () => api<MyPredictions>('/matches/demo/predictions/me'),
    enabled: Boolean(userId),
  });
}

export function useSubmitPrediction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: PredictionTarget & { bucket: PredictionBucket }) =>
      api<{ prediction: PredictionView }>('/matches/demo/predictions', 'POST', input),
    onSettled: () => client.invalidateQueries({ queryKey: keys.predictions }),
  });
}

export function useSummaries() {
  return useQuery({
    queryKey: keys.summaries,
    queryFn: () => api<{ summaries: InningsSummaryView[] }>('/matches/demo/summaries'),
    select: (data) => data.summaries,
  });
}

export function useChatHistory() {
  return useInfiniteQuery({
    queryKey: keys.chat,
    queryFn: ({ pageParam }) =>
      api<ChatPage>(`/matches/demo/chat${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (page) => (page.hasMore ? page.messages[0]?.id : undefined),
  });
}

export function useSendMessage() {
  return useMutation({
    mutationFn: (text: string) =>
      api<{ message: ChatMessageView }>('/matches/demo/chat', 'POST', { text }),
    onSuccess: ({ message }) => addChatMessage(message),
  });
}

export function addChatMessage(message: ChatMessageView): void {
  queryClient.setQueryData<InfiniteData<ChatPage>>(keys.chat, (data) => {
    if (!data) return data;
    const [newest, ...older] = data.pages;
    if (newest.messages.some((existing) => existing.id === message.id)) return data;
    const messages = [...newest.messages, message];
    return { ...data, pages: [{ ...newest, messages }, ...older] };
  });
}

export function setLeaderboard(leaderboard: LeaderboardRow[]): void {
  queryClient.setQueryData(keys.leaderboard, { leaderboard });
}

export function refreshPredictions(): void {
  queryClient.invalidateQueries({ queryKey: keys.predictions });
}

export function refreshAfterReconnect(): void {
  queryClient.invalidateQueries();
}

export function addSummary(summary: InningsSummaryView): void {
  queryClient.setQueryData<{ summaries: InningsSummaryView[] }>(keys.summaries, (data) =>
    data ? { summaries: [summary, ...data.summaries].slice(0, 4) } : data,
  );
}
