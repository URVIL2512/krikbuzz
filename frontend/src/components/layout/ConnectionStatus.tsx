import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { requestReconnect } from '../../hooks/useMatchFeed';
import { type ConnectionStatus as Status, useMatchStore } from '../../store/matchStore';
import { cx, dateTime } from '../../utils/format';

const RECONNECT_NOTICE_DELAY_MS = 2500;

const LABELS: Record<Status, string> = {
  connecting: 'Connecting',
  live: 'Connected',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

export function ConnectionBadge() {
  const connection = useMatchStore((state) => state.connection);
  const isLive = connection === 'live';
  return (
    <span
      className={cx(
        'inline-flex items-center gap-2 text-xs font-bold',
        isLive ? 'text-accent' : 'text-highlight',
      )}
    >
      <span
        aria-hidden
        className={cx('size-2 rounded-full bg-current', !isLive && 'live-dot')}
      />
      {LABELS[connection]}
    </span>
  );
}

export function ConnectionBanner() {
  const { connection, isSavedCopy, savedAt, match } = useMatchStore();
  const [isDelayed, setIsDelayed] = useState(false);
  const isLive = connection === 'live';

  useEffect(() => {
    if (isLive) return;
    const timer = setTimeout(() => setIsDelayed(true), RECONNECT_NOTICE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setIsDelayed(false);
    };
  }, [isLive]);

  if (isLive || (connection === 'connecting' && !isSavedCopy)) return null;
  if (connection !== 'offline' && !isDelayed) return null;
  const lastUpdate = savedAt ?? (match ? Date.parse(match.updatedAt) : null);
  return (
    <div
      role="status"
      className="border-b border-highlight/40 bg-highlight/12 px-4 py-2 text-sm font-semibold"
    >
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-1">
        <WifiOff aria-hidden className="size-4 text-highlight" />
        <span>
          {connection === 'offline' ? 'You are offline.' : 'Reconnecting to the match.'}
          {match && lastUpdate && ` This is the last known score from ${dateTime(lastUpdate)}.`}
        </span>
        <button
          type="button"
          onClick={requestReconnect}
          className="min-h-8 font-extrabold underline underline-offset-4"
        >
          Retry now
        </button>
      </div>
    </div>
  );
}
