import { useState } from 'react';
import { CommentaryTimeline } from '../components/commentary/CommentaryTimeline';
import { PredictionPanel } from '../components/predictions/PredictionPanel';
import { InningsSummaries } from '../components/scorecard/InningsSummaries';
import { OverHistory } from '../components/scorecard/OverHistory';
import { type TabItem, TabPanel, Tabs } from '../components/ui/Tabs';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { useMatchStore } from '../store/matchStore';

type LiveTab = 'commentary' | 'overs' | 'summary';

const TABS: TabItem<LiveTab>[] = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'overs', label: 'Overs' },
  { id: 'summary', label: 'Innings summary' },
];

export function LivePage() {
  const match = useMatchStore((state) => state.match);
  const isDesktop = useIsDesktop();
  const [active, setActive] = useState<LiveTab>('commentary');
  if (!match) return null;

  return (
    <div className="space-y-5">
      {!isDesktop && (
        <section aria-label="Predict the next over" className="rounded-2xl border border-line bg-surface p-4">
          <PredictionPanel match={match} />
        </section>
      )}
      <section aria-label="Match coverage" className="min-w-0">
        <Tabs name="coverage" items={TABS} active={active} onChange={setActive} />
        <TabPanel name="coverage" active={active} className="pt-4">
          {active === 'commentary' && <CommentaryTimeline />}
          {active === 'overs' && <OverHistory innings={match.innings.at(-1)!} />}
          {active === 'summary' && <InningsSummaries />}
        </TabPanel>
      </section>
    </div>
  );
}
