import { Check, Lock } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import type {
  MatchSnapshot,
  PredictionBucket,
  PredictionTarget,
  PredictionView,
} from '../../../../shared/types';
import { errorMessage } from '../../services/api';
import { useMyPredictions, useSubmitPrediction } from '../../services/queries';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { cx, plural } from '../../utils/format';
import { Button } from '../ui/Button';

const BUCKETS: { id: PredictionBucket; hint: string }[] = [
  { id: '0-5', hint: 'Tight over' },
  { id: '6-10', hint: 'Steady over' },
  { id: '11+', hint: 'Big over' },
];

const targetKey = (cycle: number, { innings, over }: PredictionTarget) =>
  `${cycle}-${innings}-${over}`;

function LastResult({ prediction }: { prediction: PredictionView }) {
  if (prediction.status === 'void') {
    return (
      <p className="text-sm text-muted">
        Over {prediction.over} was not bowled, so that prediction does not count.
      </p>
    );
  }
  const points = prediction.points ?? 0;
  return (
    <motion.div
      key={prediction.id}
      initial={{ scale: 0.94, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
      className="flex items-center gap-4"
    >
      <span
        className={cx(
          'score-text text-4xl leading-none font-bold',
          points === 10 ? 'text-accent' : points === 3 ? 'text-highlight' : 'text-muted',
        )}
      >
        +{points}
      </span>
      <p className="text-sm">
        <span className="block font-bold">
          {points === 10 ? 'You called it' : points === 3 ? 'So close' : 'Not this time'}
        </span>
        <span className="text-muted">
          Over {prediction.over} had {plural(prediction.actualRuns ?? 0, 'run')}, you said{' '}
          {prediction.bucket}
        </span>
      </p>
    </motion.div>
  );
}

function PredictionHistory({ predictions }: { predictions: PredictionView[] }) {
  if (predictions.length === 0) return null;
  return (
    <section className="mt-6 lg:hidden">
      <h3 className="mb-1 font-extrabold">Your recent predictions</h3>
      <ul className="divide-y divide-line text-sm">
        {predictions.map((prediction) => (
          <li key={prediction.id} className="flex items-baseline gap-3 py-2.5">
            <span className="font-bold">Over {prediction.over}</span>
            <span className="text-muted">
              {prediction.bucket}
              {prediction.status === 'scored' && `, ${plural(prediction.actualRuns!, 'run')} scored`}
            </span>
            <span className="ml-auto font-bold">
              {prediction.status === 'scored'
                ? `+${prediction.points}`
                : prediction.status === 'void'
                  ? 'Void'
                  : 'Waiting'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PredictionPanel({ match }: { match: MatchSnapshot }) {
  const { user, openDialog } = useAuthStore();
  const showToast = useUiStore((state) => state.showToast);
  const { data } = useMyPredictions();
  const submission = useSubmitPrediction();
  const [choice, setChoice] = useState<{ key: string; bucket: PredictionBucket } | null>(null);

  const target = match.predictionTarget;
  const key = target ? targetKey(match.cycle, target) : '';
  const predictions = data?.predictions ?? [];
  const submitted = target
    ? predictions.find((entry) => targetKey(entry.cycle, entry) === key)
    : undefined;
  const running = predictions.find(
    (entry) => entry.status === 'accepted' && entry.id !== submitted?.id && entry.cycle === match.cycle,
  );
  const lastFinished = predictions.find((entry) => ['scored', 'void'].includes(entry.status));
  const selected = submitted?.bucket ?? (choice?.key === key ? choice.bucket : null);

  async function handleSubmit() {
    if (!user) return openDialog('login');
    if (!target || !selected) return;
    try {
      await submission.mutateAsync({ ...target, bucket: selected });
      showToast(`Prediction saved for over ${target.over}`, 'success');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">
            {target ? `Runs in over ${target.over}` : 'Predictions are closed'}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {target
              ? `Innings ${target.innings}. Locks at the first ball of the over.`
              : 'The final over is under way. Predictions open again with the next match.'}
          </p>
        </div>
        {data?.standing && (
          <p className="shrink-0 text-right">
            <span className="score-text block text-2xl leading-none font-bold text-accent">
              {data.standing.points}
            </span>
            <span className="text-xs text-muted">points</span>
          </p>
        )}
      </div>

      {target && (
        <>
          <div role="radiogroup" aria-label={`Runs in over ${target.over}`} className="mt-4 grid grid-cols-3 gap-2">
            {BUCKETS.map((bucket) => {
              const isSelected = selected === bucket.id;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={Boolean(submitted) || submission.isPending}
                  onClick={() => setChoice({ key, bucket: bucket.id })}
                  className={cx(
                    'relative rounded-xl border-2 px-1 py-3 text-center transition',
                    isSelected
                      ? 'border-accent bg-accent/12'
                      : 'border-line bg-raised enabled:hover:border-muted disabled:opacity-50',
                  )}
                >
                  <span className="score-text block text-3xl leading-8 font-bold">{bucket.id}</span>
                  <span className="text-xs text-muted">{bucket.hint}</span>
                  {isSelected && submitted && (
                    <Check aria-hidden className="absolute top-1.5 right-1.5 size-4 text-accent" />
                  )}
                </button>
              );
            })}
          </div>
          {submitted ? (
            <p className="mt-3 flex min-h-11 items-center gap-2 text-sm font-bold text-accent">
              <Lock aria-hidden className="size-4" />
              Your prediction is in: {submitted.bucket} runs
            </p>
          ) : (
            <Button
              className="mt-3 w-full"
              disabled={Boolean(user) && !selected}
              isLoading={submission.isPending}
              onClick={handleSubmit}
            >
              {!user ? 'Log in to predict' : selected ? `Predict ${selected} runs` : 'Choose a range'}
            </Button>
          )}
        </>
      )}

      {running && (
        <p className="mt-3 text-sm text-muted">
          Over {running.over} is being played. You said{' '}
          <span className="font-bold text-text">{running.bucket}</span>.
        </p>
      )}
      {lastFinished && (
        <div className="mt-4 border-t border-line pt-4">
          <LastResult prediction={lastFinished} />
        </div>
      )}
      <p className="mt-4 text-xs leading-5 text-muted">
        Correct range 10 points, neighbouring range 3, otherwise 0. All runs in the over count,
        extras included.
      </p>
      <PredictionHistory predictions={predictions} />
    </div>
  );
}
