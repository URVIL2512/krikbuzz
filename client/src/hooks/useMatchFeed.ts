import { useEffect } from 'react';
import type { ServerEvent } from '../../../shared/types';
import { MatchFeed } from '../services/matchFeed';
import {
  addChatMessage,
  addSummary,
  refreshAfterReconnect,
  refreshPredictions,
  setLeaderboard,
} from '../services/queries';
import { useMatchStore } from '../store/matchStore';
import { useUiStore } from '../store/uiStore';

function handleEvent(event: ServerEvent): void {
  const { announce, setUnreadChat } = useUiStore.getState();
  switch (event.type) {
    case 'ball':
      if (event.dismissal) {
        announce(`Wicket. ${event.dismissal.playerOut} is out. ${event.score} for ${event.wickets}.`);
      }
      break;
    case 'chat':
      addChatMessage(event.message);
      setUnreadChat((count) => count + 1);
      break;
    case 'leaderboard':
      setLeaderboard(event.leaderboard);
      break;
    case 'prediction_result':
      refreshPredictions();
      break;
    case 'innings_end':
      announce(`End of innings ${event.innings}. ${event.scoreText}.`);
      break;
    case 'innings_summary':
      addSummary(event.summary);
      break;
    case 'match_end':
      announce(event.result.text);
      break;
  }
}

export function useMatchFeed(): void {
  useEffect(() => {
    const feed = new MatchFeed(handleEvent);
    feed.start();
    const unsubscribe = useMatchStore.subscribe((state, previous) => {
      const hasRecovered = state.connection === 'live' && previous.connection === 'reconnecting';
      if (hasRecovered) refreshAfterReconnect();
    });
    const reconnect = () => feed.reconnectNow();
    window.addEventListener('krikbuzz:reconnect', reconnect);
    return () => {
      window.removeEventListener('krikbuzz:reconnect', reconnect);
      unsubscribe();
      feed.stop();
    };
  }, []);
}

export function requestReconnect(): void {
  window.dispatchEvent(new Event('krikbuzz:reconnect'));
}
