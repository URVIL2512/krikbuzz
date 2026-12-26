import { QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { MatchLayout } from './components/layout/MatchLayout';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Toasts } from './components/ui/Toasts';
import { useMatchFeed } from './hooks/useMatchFeed';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LivePage } from './pages/LivePage';
import { AskPage, ChatPage, PredictPage } from './pages/PanelPages';
import { ScorecardPage } from './pages/ScorecardPage';
import { queryClient } from './services/queries';
import { useAuthStore } from './store/authStore';

export function App() {
  useMatchFeed();
  const restore = useAuthStore((state) => state.restore);
  useEffect(() => {
    restore();
  }, [restore]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="user">
          <BrowserRouter>
            <Routes>
              <Route element={<MatchLayout />}>
                <Route index element={<LivePage />} />
                <Route path="scorecard" element={<ScorecardPage />} />
                <Route path="leaderboard" element={<LeaderboardPage />} />
                <Route path="predict" element={<PredictPage />} />
                <Route path="chat" element={<ChatPage />} />
                <Route path="ask" element={<AskPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
          <Toasts />
        </MotionConfig>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
