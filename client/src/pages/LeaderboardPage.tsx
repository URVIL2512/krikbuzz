import { Leaderboard } from '../components/leaderboard/Leaderboard';

export function LeaderboardPage() {
  return (
    <section aria-labelledby="leaderboard-title" className="mx-auto max-w-3xl">
      <h1 id="leaderboard-title" className="text-2xl font-extrabold">
        Prediction leaderboard
      </h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        Points from every over predicted by real fans. Ties go to the fan with more correct calls,
        then fewer attempts.
      </p>
      <Leaderboard />
    </section>
  );
}
