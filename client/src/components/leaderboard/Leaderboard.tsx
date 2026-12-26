import { ArrowDown, ArrowUp, Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { LeaderboardRow } from '../../../../shared/types';
import { errorMessage } from '../../services/api';
import { useLeaderboard, useMyPredictions } from '../../services/queries';
import { useAuthStore } from '../../store/authStore';
import { cx, plural } from '../../utils/format';
import { Avatar, EmptyState, ErrorState, SkeletonRows } from '../ui/Feedback';

function useRankChanges(rows: LeaderboardRow[] | undefined): Map<string, number> {
  const previousRanks = useRef(new Map<string, number>());
  const [changes, setChanges] = useState(new Map<string, number>());
  useEffect(() => {
    if (!rows) return;
    const nextChanges = new Map<string, number>();
    for (const { userId, rank } of rows) {
      const previous = previousRanks.current.get(userId);
      if (previous !== undefined && previous !== rank) nextChanges.set(userId, previous - rank);
    }
    previousRanks.current = new Map(rows.map(({ userId, rank }) => [userId, rank]));
    setChanges(nextChanges);
  }, [rows]);
  return changes;
}

function RankChange({ change }: { change: number | undefined }) {
  if (!change) return null;
  const Icon = change > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cx('inline-flex items-center text-xs font-bold', change > 0 ? 'text-accent' : 'text-wicket')}>
      <Icon aria-hidden className="size-3" />
      <span className="sr-only">{change > 0 ? 'Up' : 'Down'} </span>
      {Math.abs(change)}
    </span>
  );
}

const PODIUM = [
  { order: 'order-2', height: 'h-28', tone: 'bg-accent/18 border-accent' },
  { order: 'order-1', height: 'h-20', tone: 'bg-raised border-line' },
  { order: 'order-3', height: 'h-16', tone: 'bg-raised border-line' },
];

function Podium({ rows }: { rows: LeaderboardRow[] }) {
  return (
    <ol className="mx-auto mb-6 flex max-w-lg items-end gap-2 pt-2">
      {rows.map((row, index) => (
        <li key={row.userId} className={cx('min-w-0 flex-1 text-center', PODIUM[index].order)}>
          <Avatar name={row.name} className={index === 0 ? 'size-14 text-base' : 'size-11 text-sm'} />
          <p className="mt-2 truncate px-1 text-sm font-bold">{row.name}</p>
          <p className="mb-2 text-xs text-muted">{row.accuracy}% accurate</p>
          <div
            className={cx(
              'flex flex-col items-center justify-center rounded-t-lg border-x border-t',
              PODIUM[index].height,
              PODIUM[index].tone,
            )}
          >
            <span className="score-text text-3xl leading-none font-bold">{row.points}</span>
            <span className="text-xs text-muted">Rank {row.rank}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Row({ row, isMe, change }: { row: LeaderboardRow; isMe: boolean; change?: number }) {
  return (
    <motion.li
      layout="position"
      className={cx(
        'flex items-center gap-3 border-b border-line px-2 py-3 last:border-b-0',
        isMe && 'rounded-lg bg-accent/10',
      )}
    >
      <span className="score-text w-7 shrink-0 text-right text-xl font-semibold text-muted">
        {row.rank}
      </span>
      <Avatar name={row.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">
          {row.name}
          {isMe && <span className="font-semibold text-accent"> (you)</span>}
        </p>
        <p className="text-xs text-muted">
          {row.correct} of {plural(row.predictions, 'prediction')} correct, {row.accuracy}%
        </p>
      </div>
      <RankChange change={change} />
      <p className="score-text shrink-0 text-2xl font-bold">
        {row.points}
        <span className="ml-1 text-sm font-semibold text-muted">pts</span>
      </p>
    </motion.li>
  );
}

export function Leaderboard({ isPreview = false }: { isPreview?: boolean }) {
  const { data, isPending, error, refetch } = useLeaderboard();
  const user = useAuthStore((state) => state.user);
  const standing = useMyPredictions().data?.standing;
  const changes = useRankChanges(data);

  if (isPending) return <SkeletonRows />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (data.length === 0) {
    return (
      <EmptyState
        icon={<Trophy />}
        title="The top spot is open"
        text="Points appear when the first predicted over finishes. Predict the next over to lead."
      />
    );
  }

  const hasPodium = !isPreview && data.length >= 3;
  const rows = isPreview ? data.slice(0, 5) : hasPodium ? data.slice(3) : data;
  const isMeListed = user && data.slice(0, isPreview ? 5 : undefined).some((row) => row.userId === user.id);

  return (
    <div>
      {hasPodium && <Podium rows={data.slice(0, 3)} />}
      <ol>
        {rows.map((row) => (
          <Row
            key={row.userId}
            row={row}
            isMe={row.userId === user?.id}
            change={changes.get(row.userId)}
          />
        ))}
      </ol>
      {standing && (!isMeListed || (hasPodium && standing.rank <= 3)) && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="mb-1 text-sm font-bold">Your position</p>
          <ol>
            <Row row={standing} isMe />
          </ol>
        </div>
      )}
    </div>
  );
}
