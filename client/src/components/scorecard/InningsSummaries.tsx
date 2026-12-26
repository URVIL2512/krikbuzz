import { FileText, Sparkles } from 'lucide-react';
import type { InningsSummaryView } from '../../../../shared/types';
import { errorMessage } from '../../services/api';
import { useSummaries } from '../../services/queries';
import { TeamBadge } from '../ui/Brand';
import { EmptyState, ErrorState, SkeletonRows } from '../ui/Feedback';

function Summary({ summary }: { summary: InningsSummaryView }) {
  return (
    <article className="border-b border-line py-5 last:border-b-0">
      <header className="flex items-center gap-3">
        <TeamBadge code={summary.team} className="w-8" />
        <div>
          <h3 className="font-extrabold">{summary.scoreText}</h3>
          <p className="text-xs text-muted">
            Match {summary.cycle}, innings {summary.innings}
          </p>
        </div>
        {summary.source === 'ai' && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-bold text-accent">
            <Sparkles aria-hidden className="size-3.5" />
            AI summary
          </span>
        )}
      </header>
      <p className="mt-3 max-w-prose text-[0.9375rem] leading-6">{summary.summary}</p>
      <ul className="mt-3 max-w-prose list-disc space-y-1.5 pl-5 text-sm marker:text-accent">
        {summary.highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
    </article>
  );
}

export function InningsSummaries() {
  const { data, isPending, error, refetch } = useSummaries();
  if (isPending) return <SkeletonRows count={3} />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (data.length === 0) {
    return (
      <EmptyState
        icon={<FileText />}
        title="No innings has finished yet"
        text="A short summary with three highlights appears after each innings."
      />
    );
  }
  return data.map((summary) => (
    <Summary key={`${summary.cycle}-${summary.innings}`} summary={summary} />
  ));
}
