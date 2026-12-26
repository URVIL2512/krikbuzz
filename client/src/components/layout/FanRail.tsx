import { useState } from 'react';
import { useLocation } from 'react-router';
import type { MatchSnapshot } from '../../../../shared/types';
import { useUiStore } from '../../store/uiStore';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { ChatPanel } from '../chat/ChatPanel';
import { Leaderboard } from '../leaderboard/Leaderboard';
import { PredictionPanel } from '../predictions/PredictionPanel';
import { type TabItem, TabPanel, Tabs } from '../ui/Tabs';

type RailTab = 'chat' | 'ask' | 'leaders';

export function FanRail({ match }: { match: MatchSnapshot }) {
  const unreadChat = useUiStore((state) => state.unreadChat);
  const { pathname } = useLocation();
  const [active, setActive] = useState<RailTab>(pathname === '/ask' ? 'ask' : 'chat');
  const tabs: TabItem<RailTab>[] = [
    { id: 'chat', label: 'Fan chat', badge: active === 'chat' ? 0 : unreadChat },
    { id: 'ask', label: 'Ask AI' },
    { id: 'leaders', label: 'Leaders' },
  ];

  return (
    <aside aria-label="Fan zone" className="space-y-5">
      <section aria-label="Predict the next over" className="rounded-2xl border border-line bg-surface p-5">
        <PredictionPanel match={match} />
      </section>
      <div className="rounded-2xl border border-line bg-surface">
        <div className="px-3">
          <Tabs name="fan-zone" items={tabs} active={active} onChange={setActive} isStretched />
        </div>
        <TabPanel name="fan-zone" active={active} className="h-[30rem] p-4">
          {active === 'chat' && <ChatPanel />}
          {active === 'ask' && <AssistantPanel />}
          {active === 'leaders' && (
            <div className="h-full overflow-y-auto">
              <Leaderboard isPreview />
            </div>
          )}
        </TabPanel>
      </div>
    </aside>
  );
}
