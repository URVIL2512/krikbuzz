import { Trophy } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { BatterLine, InningsCard, MatchSnapshot, TeamInfo } from '../../../../shared/types';
import { useMatchStore } from '../../store/matchStore';
import { cx, plural, shortName, surname } from '../../utils/format';
import { BallChip, EmptyBall } from '../ui/BallChip';
import { RunsChart } from '../scorecard/RunsChart';
import { TeamBadge, teamColor } from '../ui/Brand';

const FLASH_MS = 1600;

function PitchBackdrop() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1200 320"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 hidden size-full sm:block"
      fill="none"
      stroke="var(--pitch)"
    >
      <g opacity="0.13" strokeWidth="1.5">
        <ellipse cx="600" cy="160" rx="560" ry="250" />
        <ellipse cx="600" cy="160" rx="300" ry="140" strokeDasharray="6 9" />
        <g className="xl:hidden">
          <path d="M455 118h290v84H455z" fill="var(--pitch)" fillOpacity="0.25" />
        <path d="M482 106v108M718 106v108M470 118v84M730 118v84" />
          <path d="M470 152v16M730 152v16" strokeWidth="5" />
        </g>
      </g>
    </svg>
  );
}

function useBoundaryFlash(): string | null {
  const latest = useMatchStore((state) => state.balls[0]);
  const isLive = useMatchStore((state) => state.connection === 'live');
  const [flash, setFlash] = useState<{ seq: number; text: string } | null>(null);
  const seq = latest?.seq;
  const text = latest?.isWicket
    ? 'Wicket'
    : latest?.batRuns === 6
      ? 'Six'
      : latest?.batRuns === 4
        ? 'Four'
        : null;

  useEffect(() => {
    if (!isLive || !seq || !text) return;
    setFlash({ seq, text });
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [isLive, seq, text]);

  return flash?.text ?? null;
}

const FLASH_STYLES: Record<string, string> = {
  Wicket: 'bg-wicket-solid text-white',
  Six: 'bg-six text-on-ball',
  Four: 'bg-four text-on-ball',
};

function BoundaryFlash() {
  const flash = useBoundaryFlash();
  return (
    <AnimatePresence>
      {flash && (
        <motion.span
          key={flash}
          aria-hidden
          initial={{ opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className={cx(
            'score-text rounded-md px-2.5 py-0.5 text-lg leading-6 font-bold uppercase sm:text-xl',
            FLASH_STYLES[flash],
          )}
        >
          {flash}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function BattingScore({ innings }: { innings: InningsCard }) {
  return (
    <div className="flex items-center gap-4 sm:gap-6">
      <TeamBadge code={innings.battingTeam.code} className="w-12 sm:w-16 lg:w-20" />
      <div className="min-w-0">
        <p className="flex min-h-9 items-center gap-2 text-sm font-bold sm:text-base">
          {innings.battingTeam.name}
          <span className="font-semibold text-muted">batting</span>
          <BoundaryFlash />
        </p>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <p className="score-text text-7xl leading-[0.9] font-bold whitespace-nowrap sm:text-8xl lg:text-[7.5rem] short:text-7xl">
            <motion.span
              key={innings.runs}
              initial={{ y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.22 }}
              className="inline-block"
            >
              {innings.runs}
            </motion.span>
            <span className="text-muted">/</span>
            {innings.wickets}
          </p>
          <div className="flex h-9 items-center gap-3 pb-1 lg:pb-3">
            <p className="score-text text-2xl font-semibold sm:text-3xl">
              {innings.overs}
              <span className="ml-1 text-base text-muted sm:text-lg">/ 20 ov</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Rate({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="score-text text-2xl font-semibold sm:text-3xl">{value}</dd>
    </div>
  );
}

function OpponentLine({ match, team }: { match: MatchSnapshot; team: TeamInfo }) {
  const innings = match.innings.find((card) => card.battingTeam.code === team.code);
  return (
    <div className="flex items-center gap-3">
      <TeamBadge code={team.code} className="w-8" />
      <span className="font-bold">{team.name}</span>
      <span className="score-text ml-auto text-2xl font-semibold">
        {innings ? `${innings.runs}/${innings.wickets}` : ''}
        <span className="ml-2 text-base text-muted">
          {innings ? `${innings.overs} ov` : 'yet to bat'}
        </span>
      </span>
    </div>
  );
}

function BatterCell({ batter }: { batter: BatterLine }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1.5 text-sm font-bold">
        <PlayerName name={batter.name} />
        {batter.onStrike && (
          <span className="size-2 shrink-0 rounded-full bg-accent" role="img" aria-label="On strike" />
        )}
      </p>
      <p className="score-text text-xl font-semibold">
        {batter.runs}
        <span className="ml-1 text-base text-muted">({batter.balls})</span>
      </p>
      <p className="text-xs text-muted">
        SR {batter.strikeRate.toFixed(1)}
        <span className="hidden lg:inline">
          , {plural(batter.fours, 'four')}, {batter.sixes} {batter.sixes === 1 ? 'six' : 'sixes'}
        </span>
      </p>
    </div>
  );
}

function PlayerName({ name }: { name: string }) {
  return (
    <span className="truncate text-xs xs:text-sm">
      <span className="sm:hidden">{surname(name)}</span>
      <span className="hidden sm:inline">{shortName(name)}</span>
    </span>
  );
}

function CreaseStrip({ innings }: { innings: InningsCard }) {
  const findBatter = (name: string) => innings.batters.find((batter) => batter.name === name);
  const atCrease = [findBatter(innings.striker), findBatter(innings.nonStriker)]
    .filter((batter): batter is BatterLine => batter !== undefined)
    .sort((a, b) => innings.batters.indexOf(a) - innings.batters.indexOf(b));
  const bowler = innings.bowlers.find((entry) => entry.name === innings.bowler);
  const { runs, balls } = innings.currentPartnership;

  return (
    <div className="flex gap-3 xs:gap-4 sm:gap-6">
      {atCrease.map((batter) => (
        <BatterCell key={batter.name} batter={batter} />
      ))}
      {bowler && (
        <div className="min-w-0 flex-1 border-l border-line pl-3 xs:pl-4 sm:pl-6">
          <p className="flex text-sm font-bold">
            <PlayerName name={bowler.name} />
          </p>
          <p className="score-text text-xl font-semibold">
            {bowler.wickets}/{bowler.runs}
            <span className="ml-1 text-base text-muted">({bowler.overs})</span>
          </p>
          <p className="text-xs text-muted">Econ {bowler.economy.toFixed(1)}</p>
        </div>
      )}
      <div className="hidden min-w-0 flex-1 border-l border-line pl-6 md:block">
        <p className="text-sm font-bold">Partnership</p>
        <p className="score-text text-xl font-semibold">
          {runs}
          <span className="ml-1 text-base text-muted">({balls})</span>
        </p>
        <p className="text-xs text-muted">Wicket {innings.currentPartnership.wicket}</p>
      </div>
    </div>
  );
}

function OverTrack({ innings }: { innings: InningsCard }) {
  const current = innings.overHistory.at(-1);
  const previous = innings.overHistory.at(-2);
  const balls = current?.balls ?? [];
  const legalBalls = innings.legalBalls % 6 || (current?.complete ? 6 : 0);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="shrink-0 text-xs font-semibold text-muted">
          Over {current?.over ?? 1}
          {current && <span className="ml-1.5 text-text">{plural(current.runs, 'run')}</span>}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {balls.map((symbol, index) => (
            <BallChip key={index} symbol={symbol} />
          ))}
          {Array.from({ length: 6 - legalBalls }, (_, index) => (
            <EmptyBall key={`empty-${index}`} />
          ))}
        </div>
      </div>
      {previous && (
        <p className="hidden text-xs font-semibold text-muted sm:block">
          Last over <span className="text-text">{plural(previous.runs, 'run')}</span> off{' '}
          {previous.bowler}
        </p>
      )}
    </div>
  );
}

function MatchProgress({ innings }: { innings: InningsCard }) {
  const hasTarget = innings.target !== null;
  const progress = hasTarget
    ? Math.min(100, (innings.runs * 100) / innings.target!)
    : (innings.legalBalls * 100) / 120;
  const label = hasTarget
    ? `${innings.runs} of ${innings.target} runs`
    : `${innings.legalBalls} of 120 balls`;
  return (
    <div
      role="progressbar"
      aria-label="Innings progress"
      aria-valuenow={Math.round(progress)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={label}
      className="h-1 bg-raised"
    >
      <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${progress}%` }} />
    </div>
  );
}

export function Scoreboard({ match }: { match: MatchSnapshot }) {
  const innings = match.innings.at(-1)!;
  const connection = useMatchStore((state) => state.connection);
  const showsPreviousResult = match.previousResult && match.currentInnings === 1;

  return (
    <section
      aria-label="Match scoreboard"
      className="relative isolate overflow-hidden rounded-2xl border border-line bg-hero"
    >
      <div
        aria-hidden
        className="absolute inset-0 opacity-25"
        style={{
          background: `radial-gradient(60rem 24rem at 0% 0%, ${teamColor(innings.battingTeam.code)}, transparent 70%)`,
        }}
      />
      <PitchBackdrop />
      <div className="relative px-4 pt-4 pb-4 sm:px-7 sm:pt-5 lg:px-9">
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted sm:text-sm">
          {connection === 'live' && match.status === 'live' && (
            <span className="inline-flex items-center gap-1.5 rounded bg-wicket-solid px-2 py-0.5 text-xs font-extrabold text-white">
              <span aria-hidden className="live-dot size-1.5 rounded-full bg-white" />
              Live
            </span>
          )}
          <span className="font-bold text-text">Simulated T20 match</span>
          <span className="hidden sm:inline">{match.tossText}</span>
        </div>

        <div className="grid items-end gap-5 md:grid-cols-[minmax(0,1fr)_minmax(15rem,20rem)] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_20rem_17rem] short:grid-cols-[minmax(0,1fr)_15rem]">
          <BattingScore innings={innings} />
          <div className="hidden pb-1 xl:block">
            <RunsChart innings={innings} />
          </div>
          <div className="space-y-3 md:pb-2">
            <OpponentLine match={match} team={innings.bowlingTeam} />
            <p className="text-base leading-snug font-bold text-highlight sm:text-lg">
              {match.status === 'completed' && (
                <Trophy aria-hidden className="mr-2 inline size-5 align-[-0.2em]" />
              )}
              {match.situation}
            </p>
            <dl className="flex gap-7">
              <Rate label="Run rate" value={innings.runRate.toFixed(2)} />
              {innings.requiredRunRate !== null && !innings.isComplete && (
                <Rate label="Required rate" value={innings.requiredRunRate.toFixed(2)} />
              )}
              {innings.target !== null && <Rate label="Target" value={String(innings.target)} />}
            </dl>
          </div>
        </div>
      </div>

      <MatchProgress innings={innings} />
      <div className="relative space-y-4 bg-surface px-4 py-4 sm:px-7 lg:px-9">
        <CreaseStrip innings={innings} />
        <OverTrack innings={innings} />
        {showsPreviousResult && (
          <p className="border-t border-line pt-3 text-sm text-muted">
            Previous match: <span className="font-bold text-text">{match.previousResult!.text}</span>
          </p>
        )}
      </div>
    </section>
  );
}
