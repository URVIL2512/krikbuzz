import type { Types } from 'mongoose';
import type { PredictionBucket, PredictionTarget, PredictionView } from '../../../shared/types.js';
import { getPredictionTarget } from '../cricket/snapshot.js';
import { type Prediction, PredictionModel } from '../models/Prediction.js';
import { HttpError } from '../utils/httpError.js';
import { isDuplicateKeyError } from './authService.js';
import { getMatch } from './matchService.js';

export interface PredictionInput extends PredictionTarget {
  bucket: PredictionBucket;
}

type StoredPrediction = Prediction & { _id: Types.ObjectId };

export function toPredictionView(prediction: StoredPrediction): PredictionView {
  const { cycle, innings, over, bucket, status, points, actualRuns } = prediction;
  return {
    id: String(prediction._id),
    cycle,
    innings,
    over,
    bucket,
    status,
    points,
    actualRuns,
  };
}

function assertTargetIsOpen(target: PredictionTarget | null, input: PredictionTarget): void {
  if (target && target.innings === input.innings && target.over === input.over) return;
  const isPast =
    !target ||
    input.innings < target.innings ||
    (input.innings === target.innings && input.over < target.over);
  throw new HttpError(
    409,
    isPast ? 'prediction_locked' : 'prediction_not_open',
    isPast
      ? 'Predictions are locked for this over'
      : 'Predictions for this over are not open yet',
    { predictionTarget: target },
  );
}

export async function submitPrediction(
  matchId: string,
  userId: Types.ObjectId,
  input: PredictionInput,
): Promise<PredictionView> {
  const before = await getMatch(matchId);
  assertTargetIsOpen(getPredictionTarget(before.state), input);

  const cycle = before.state.cycle;
  let prediction;
  try {
    prediction = await PredictionModel.create({ matchId, cycle, userId, ...input });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, 'already_predicted', 'You have already predicted this over');
    }
    throw error;
  }

  const after = await getMatch(matchId);
  try {
    assertTargetIsOpen(
      after.state.cycle === cycle ? getPredictionTarget(after.state) : null,
      input,
    );
  } catch (error) {
    await PredictionModel.deleteOne({ _id: prediction._id });
    throw error;
  }

  prediction.status = 'accepted';
  await prediction.save();
  return toPredictionView(prediction);
}

export async function getUserPredictions(
  matchId: string,
  userId: Types.ObjectId,
): Promise<PredictionView[]> {
  const predictions = await PredictionModel.find({ matchId, userId })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean<StoredPrediction[]>();
  return predictions.map(toPredictionView);
}
