import { ArrowUp, Radio, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BallEvent } from '../../../../shared/types';
import { api, errorMessage } from '../../services/api';
import { useMatchStore } from '../../store/matchStore';
import { useUiStore } from '../../store/uiStore';
import { ballLabel, cx, plural } from '../../utils/format';
import { BallChip } from '../ui/BallChip';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/Feedback';

const HEADER_OFFSET = 130;

export function ballSymbol(ball: BallEvent): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.runs > 1 ? `Wd+${ball.runs - 1}` : 'Wd';
  if (ball.extraType === 'no-ball') return ball.batRuns > 0 ? `Nb+${ball.batRuns}` : 'Nb';
  if (ball.extraType === 'bye') return `${ball.runs}b`;
  if (ball.extraType === 'leg-bye') return `${ball.runs}lb`;
  return String(ball.runs);
}

interface OverGroup {
  key: string;
  innings: number;
  over: number;
  balls: BallEvent[];
}

function groupByOver(balls: BallEvent[]): OverGroup[] {
  const groups: OverGroup[] = [];
  for (const ball of balls) {
    const key = `${ball.cycle}-${ball.innings}-${ball.over}`;
    const last = groups.at(-1);
    if (last?.key === key) last.balls.push(ball);
    else groups.push({ key, innings: ball.innings, over: ball.over, balls: [ball] });
  }
  return groups;
}

function OverHeading({ group, isPartial }: { group: OverGroup; isPartial: boolean }) {
  const latest = group.balls[0];
  const runs = group.balls.reduce((sum, ball) => sum + ball.runs, 0);
  const wickets = group.balls.filter((ball) => ball.isWicket).length;
  const isOverComplete = latest.ball === 6 && latest.isLegal;
  return (
    <h3 className="flex flex-wrap items-baseline gap-x-3 rounded-lg bg-raised px-3 py-2 text-sm font-bold">
      {isOverComplete ? 'End of over' : 'Over'} {group.over}
      {!isPartial && (
        <span className="font-semibold text-muted">
          {plural(runs, 'run')}
          {wickets > 0 && `, ${plural(wickets, 'wicket')}`}
        </span>
      )}
      <span className="score-text ml-auto text-lg leading-none">
        {latest.score}/{latest.wickets}
      </span>
    </h3>
  );
}

function BallRow({ ball, isNew }: { ball: BallEvent; isNew: boolean }) {
  const isWicket = ball.isWicket;
  const isBoundary = ball.batRuns === 4 || ball.batRuns === 6;
  return (
    <motion.li
      initial={isNew ? { opacity: 0, y: -10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cx(
        'flex min-h-14 gap-3 border-b border-line px-1 py-3 last:border-b-0 sm:gap-4 sm:px-3',
        isWicket && 'bg-wicket-solid/10',
        ball.batRuns === 4 && 'bg-four/8',
        ball.batRuns === 6 && 'bg-six/12',
      )}
    >
      <span className="score-text w-9 shrink-0 pt-1.5 text-right text-lg leading-none font-semibold text-muted">
        {ballLabel(ball.over, ball.ball)}
      </span>
      <BallChip symbol={ballSymbol(ball)} />
      <div className="min-w-0 flex-1">
        <p className={cx('text-[0.9375rem] leading-6 not-only:mt-0 only:mt-1', (isWicket || isBoundary) && 'font-bold')}>
          {ball.commentary}
          {ball.commentarySource === 'ai' && (
            <Sparkles
              role="img"
              aria-label="Written by AI"
              className="ml-1.5 inline size-3.5 align-[-0.1em] text-accent"
            />
          )}
        </p>
        {ball.commentarySource === 'ai' && (
          <p className="text-xs text-muted">
            {ball.bowler} to {ball.batsman}
          </p>
        )}
      </div>
      {isWicket && (
        <span className="score-text shrink-0 pt-1 text-lg leading-none font-semibold">
          {ball.score}/{ball.wickets}
        </span>
      )}
    </motion.li>
  );
}

function useReadingPosition(latestSeq: number) {
  const top = useRef<HTMLDivElement>(null);
  const [frozenSeq, setFrozenSeq] = useState<number | null>(null);
  const seq = useRef(latestSeq);

  useEffect(() => {
    seq.current = latestSeq;
  }, [latestSeq]);

  useEffect(() => {
    const handleScroll = () => {
      const isReadingOlder = (top.current?.getBoundingClientRect().top ?? 0) < HEADER_OFFSET - 60;
      setFrozenSeq((current) => (isReadingOlder ? (current ?? seq.current) : null));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const jumpToLatest = () => {
    setFrozenSeq(null);
    const position = (top.current?.getBoundingClientRect().top ?? 0) + window.scrollY;
    window.scrollTo({ top: position - HEADER_OFFSET });
  };
  return { top, frozenSeq, jumpToLatest };
}

export function CommentaryTimeline() {
  const balls = useMatchStore((state) => state.balls);
  const addOlderBalls = useMatchStore((state) => state.addOlderBalls);
  const showToast = useUiStore((state) => state.showToast);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [openedAtSeq] = useState(() => balls[0]?.seq ?? 0);
  const latestSeq = balls[0]?.seq ?? 0;
  const { top, frozenSeq, jumpToLatest } = useReadingPosition(latestSeq);

  const groups = useMemo(
    () => groupByOver(frozenSeq === null ? balls : balls.filter((ball) => ball.seq <= frozenSeq)),
    [balls, frozenSeq],
  );
  const newCount = frozenSeq === null ? 0 : latestSeq - frozenSeq;
  const oldestSeq = balls.at(-1)?.seq ?? 0;

  async function loadOlder() {
    setIsLoadingOlder(true);
    try {
      const older = await api<{ balls: BallEvent[] }>(`/matches/demo/feed?before=${oldestSeq}`);
      addOlderBalls(older.balls);
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      setIsLoadingOlder(false);
    }
  }

  if (balls.length === 0) {
    return (
      <EmptyState
        icon={<Radio />}
        title="The first ball is on its way"
        text="Commentary appears here as soon as play starts."
      />
    );
  }

  return (
    <div ref={top}>
      {newCount > 0 && (
        <div className="sticky top-32 z-20 flex h-0 justify-center">
          <button
            type="button"
            onClick={jumpToLatest}
            className="flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-sm font-bold text-on-accent shadow-lg"
          >
            <ArrowUp aria-hidden className="size-4" />
            {newCount === 1 ? '1 new delivery' : `${newCount} new deliveries`}
          </button>
        </div>
      )}
      <div className="space-y-4">
        {groups.map((group, index) => (
          <section key={group.key}>
            <OverHeading
              group={group}
              isPartial={index === groups.length - 1 && group.balls.at(-1)!.seq !== 1}
            />
            <ol>
              {group.balls.map((ball) => (
                <BallRow key={ball.seq} ball={ball} isNew={ball.seq > openedAtSeq} />
              ))}
            </ol>
          </section>
        ))}
      </div>
      {oldestSeq > 1 && (
        <div className="flex justify-center py-5">
          <Button variant="secondary" isLoading={isLoadingOlder} onClick={loadOlder}>
            Load earlier deliveries
          </Button>
        </div>
      )}
    </div>
  );
}
