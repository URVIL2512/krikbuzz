import { useState } from 'react';
import type { InningsCard } from '../../../../shared/types';
import { cx, plural } from '../../utils/format';

const OVERS = Array.from({ length: 20 }, (_, index) => index + 1);
const LABELLED_OVERS = [1, 5, 10, 15, 20];
const SMALLEST_SCALE = 12;
const MAX_BAR_PERCENT = 66;

export function RunsChart({ innings }: { innings: InningsCard }) {
  const [activeOver, setActiveOver] = useState<number | null>(null);
  const overs = innings.overHistory;
  const mostRuns = Math.max(0, ...overs.map((over) => over.runs));
  const scale = Math.max(SMALLEST_SCALE, mostRuns);
  const bestOver = overs.find((over) => over.runs === mostRuns && mostRuns > 0);
  const active = overs.find((over) => over.over === activeOver);

  return (
    <figure className="w-full">
      <figcaption className="flex min-h-5 items-center justify-between gap-3 text-xs font-semibold text-muted">
        {active ? (
          <span className="truncate text-text">
            Over {active.over}: {plural(active.runs, 'run')}
            {active.wickets > 0 && `, ${plural(active.wickets, 'wicket')}`}, {active.bowler}
          </span>
        ) : (
          <span>Runs per over</span>
        )}
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-wicket" />
          Wicket
        </span>
      </figcaption>
      <div
        role="img"
        aria-label={`Runs per over for ${innings.battingTeam.name}. ${
          bestOver ? `Best over ${bestOver.over} with ${plural(bestOver.runs, 'run')}.` : 'No runs yet.'
        }`}
        onPointerLeave={() => setActiveOver(null)}
        className="mt-1 flex h-28 border-b border-line"
      >
        {OVERS.map((number) => {
          const over = overs[number - 1];
          return (
            <div
              key={number}
              onPointerEnter={() => setActiveOver(over ? number : null)}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            >
              {over && over === bestOver && (
                <span className="score-text text-sm leading-4 font-bold">{over.runs}</span>
              )}
              {over &&
                Array.from({ length: Math.min(over.wickets, 3) }, (_, index) => (
                  <span key={index} className="mb-0.5 size-2 shrink-0 rounded-full bg-wicket" />
                ))}
              {over && (
                <span
                  className={cx(
                    'w-3/5 max-w-6 shrink-0 rounded-t bg-accent transition-[height,opacity] duration-300',
                    active && active !== over && 'opacity-45',
                  )}
                  style={{ height: `${(over.runs * MAX_BAR_PERCENT) / scale}%` }}
                />
              )}
            </div>
          );
        })}
      </div>
      <div aria-hidden className="mt-1 flex text-[0.6875rem] text-muted">
        {OVERS.map((number) => (
          <span key={number} className="min-w-0 flex-1 text-center">
            {LABELLED_OVERS.includes(number) && number}
          </span>
        ))}
      </div>
    </figure>
  );
}
