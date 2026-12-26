import type { MatchSnapshot } from '../../../../shared/types';
import { BallChip } from '../ui/BallChip';
import { TeamBadge } from '../ui/Brand';

export function CompactScore({ match }: { match: MatchSnapshot }) {
  const innings = match.innings.at(-1)!;
  return (
    <div className="border-b border-line bg-surface">
      <div className="mx-auto flex h-13 max-w-[88rem] items-center gap-3 px-3 sm:px-5">
        <TeamBadge code={innings.battingTeam.code} className="w-6" />
        <p className="score-text text-2xl leading-none font-bold whitespace-nowrap">
          {innings.runs}/{innings.wickets}
          <span className="ml-2 text-base font-semibold text-muted">{innings.overs} ov</span>
        </p>
        <p className="hidden truncate text-sm font-semibold text-muted sm:block">
          {match.situation}
        </p>
        <div className="ml-auto flex justify-end gap-1 overflow-hidden">
          {(innings.overHistory.at(-1)?.balls ?? []).slice(-6).map((symbol, index) => (
            <BallChip key={index} symbol={symbol} size="small" />
          ))}
        </div>
      </div>
    </div>
  );
}
