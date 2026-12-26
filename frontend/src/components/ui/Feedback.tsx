import type { ReactNode } from 'react';
import { cx } from '../../utils/format';
import { Button } from './Button';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse bg-raised', className ?? 'rounded-md')} />;
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-4 py-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3 rounded" />
            <Skeleton className="h-3 w-4/5 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, text, action }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-xs flex-col items-center py-10 text-center">
      <span className="mb-3 text-muted [&>svg]:size-7">{icon}</span>
      <p className="font-bold">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-xs flex-col items-center py-10 text-center">
      <p className="text-sm text-muted">{message}</p>
      <Button variant="secondary" className="mt-4" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function Avatar({ name, className = 'size-9 text-xs' }: { name: string; className?: string }) {
  const letters = name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean);
  return (
    <span
      aria-hidden
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-raised font-extrabold text-accent uppercase',
        className,
      )}
    >
      {letters[0]}
      {letters.length > 1 && letters.at(-1)}
    </span>
  );
}
