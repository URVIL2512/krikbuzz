import type { InningsCard } from '../../../../shared/types';
import { plural } from '../../utils/format';
import { BallChip } from '../ui/BallChip';
import { RunsChart } from './RunsChart';

export function OverHistory({ innings }: { innings: InningsCard }) {
  const overs = [...innings.overHistory].reverse();
  if (overs.length === 0) {
    return <p className="py-6 text-sm text-muted">The first over has not started yet.</p>;
  }
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-surface p-4">
        <RunsChart innings={innings} />
      </div>
      <ol className="divide-y divide-line">
        {overs.map((over) => (
          <li key={over.over} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-3 gap-y-2 py-3">
            <span className="score-text text-2xl font-semibold text-muted">{over.over}</span>
            <div className="min-w-0">
              <p className="mb-1.5 text-sm font-semibold text-muted">{over.bowler}</p>
              <div className="flex flex-wrap gap-1.5">
                {over.balls.map((symbol, index) => (
                  <BallChip key={index} symbol={symbol} size="small" />
                ))}
              </div>
            </div>
            <p className="text-right text-sm font-bold">
              {plural(over.runs, 'run')}
              {over.wickets > 0 && (
                <span className="block text-wicket">{plural(over.wickets, 'wicket')}</span>
              )}
              {!over.complete && !innings.isComplete && (
                <span className="block font-semibold text-muted">in progress</span>
              )}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
