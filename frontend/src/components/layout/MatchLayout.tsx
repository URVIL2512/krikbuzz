import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { requestReconnect } from '../../hooks/useMatchFeed';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { LivePage } from '../../pages/LivePage';
import { useMatchStore } from '../../store/matchStore';
import { cx } from '../../utils/format';
import { AuthDialog } from '../auth/AuthDialog';
import { CompactScore } from '../scoreboard/CompactScore';
import { Scoreboard } from '../scoreboard/Scoreboard';
import { ScoreboardSkeleton } from '../scoreboard/ScoreboardSkeleton';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { ErrorState } from '../ui/Feedback';
import { Announcer } from './Announcer';
import { BottomNav } from './BottomNav';
import { ConnectionBanner } from './ConnectionStatus';
import { FanRail } from './FanRail';
import { Header } from './Header';

const PANEL_ROUTES = ['/predict', '/chat', '/ask'];

function useIsScoreboardHidden(isMounted: boolean) {
  const scoreboard = useRef<HTMLDivElement>(null);
  const [isHidden, setIsHidden] = useState(false);
  useEffect(() => {
    const element = scoreboard.current;
    if (!isMounted || !element) {
      setIsHidden(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setIsHidden(!entry.isIntersecting), {
      rootMargin: '-110px 0px 0px 0px',
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isMounted]);
  return { scoreboard, isHidden };
}

export function MatchLayout() {
  const { match, loadError, connection } = useMatchStore();
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const isPanelRoute = PANEL_ROUTES.includes(pathname);
  const isLiveView = pathname === '/' || (isDesktop && isPanelRoute);
  const showsRail = isDesktop && isLiveView;
  const hasMatch = match !== null;
  const missingMatchMessage =
    connection === 'offline'
      ? 'You are offline and no score is saved on this device yet. Connect once to save it.'
      : loadError;
  const { scoreboard, isHidden } = useIsScoreboardHidden(hasMatch && isLiveView);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-dvh pb-[calc(var(--nav-height)+env(safe-area-inset-bottom))] lg:pb-0">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-accent px-4 py-2 font-bold text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to match
      </a>
      <Header />
      <ConnectionBanner />
      {match && (!isLiveView || isHidden) && (
        <div
          className={cx(
            'top-(--header-offset) z-30',
            isLiveView ? 'fixed inset-x-0' : 'sticky',
            isPanelRoute && 'short:hidden',
          )}
        >
          <CompactScore match={match} />
        </div>
      )}
      <main id="content" className="mx-auto max-w-[88rem] px-3 py-4 sm:px-5 lg:py-6 short:py-2">
        <h1 className="sr-only">India vs Australia, simulated T20 live</h1>
        {!match && !missingMatchMessage && <ScoreboardSkeleton />}
        {!match && missingMatchMessage && (
          <ErrorState message={missingMatchMessage} onRetry={requestReconnect} />
        )}
        {match && (
          <ErrorBoundary>
            {isLiveView && (
              <div ref={scoreboard}>
                <Scoreboard match={match} />
              </div>
            )}
            <div
              className={
                showsRail
                  ? 'mt-6 grid grid-cols-[minmax(0,1fr)_23.5rem] items-start gap-8 xl:gap-12'
                  : isLiveView
                    ? 'mt-5'
                    : ''
              }
            >
              {isLiveView ? <LivePage /> : <Outlet />}
              {showsRail && <FanRail match={match} />}
            </div>
          </ErrorBoundary>
        )}
      </main>
      <BottomNav />
      <AuthDialog />
      <Announcer />
    </div>
  );
}
