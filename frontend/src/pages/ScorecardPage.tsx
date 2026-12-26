import { Scorecard } from '../components/scorecard/Scorecard';
import { useMatchStore } from '../store/matchStore';

export function ScorecardPage() {
  const match = useMatchStore((state) => state.match);
  if (!match) return null;
  return (
    <section aria-labelledby="scorecard-title">
      <h1 id="scorecard-title" className="mb-4 text-2xl font-extrabold">
        Scorecard
      </h1>
      <Scorecard match={match} />
    </section>
  );
}
