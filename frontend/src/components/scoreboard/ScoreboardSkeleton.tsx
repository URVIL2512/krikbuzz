import { Skeleton } from '../ui/Feedback';

export function ScoreboardSkeleton() {
  return (
    <div role="status" aria-label="Loading the live match" className="space-y-5">
      <div className="rounded-2xl border border-line bg-hero p-5 sm:p-8">
        <Skeleton className="mb-6 h-4 w-44 rounded-md" />
        <div className="flex items-center gap-5">
          <Skeleton className="h-16 w-14 rounded-md" />
          <Skeleton className="h-20 w-52 rounded-md" />
        </div>
        <div className="mt-8 flex gap-6">
          <Skeleton className="h-14 flex-1 rounded-md" />
          <Skeleton className="h-14 flex-1 rounded-md" />
          <Skeleton className="h-14 flex-1 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-72 w-full rounded-md" />
    </div>
  );
}
