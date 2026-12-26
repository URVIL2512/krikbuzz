import mongoose from 'mongoose';
import { bucketForRuns, pointsForPrediction } from '../cricket/rules.js';
import { LeaderboardModel } from '../models/LeaderboardEntry.js';
import { MatchModel, type OverSettlement } from '../models/Match.js';
import { PredictionModel } from '../models/Prediction.js';
import { logger } from '../utils/logger.js';
import type { EventBus } from './eventBus.js';
import { getLeaderboard } from './leaderboardService.js';
import { getMatch } from './matchService.js';

const SETTLEMENT_BATCH = 500;

export class SettlementService {
  private running: Promise<void> | null = null;
  private runAgain = false;

  constructor(
    private readonly matchId: string,
    private readonly bus: EventBus,
  ) {}

  trigger(): void {
    if (this.running) {
      this.runAgain = true;
      return;
    }
    this.running = this.processAll()
      .catch((error) => logger.error({ err: error }, 'Prediction settlement failed'))
      .finally(() => {
        this.running = null;
        if (this.runAgain) {
          this.runAgain = false;
          this.trigger();
        }
      });
  }

  async waitUntilIdle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async processAll(): Promise<void> {
    const { pendingSettlements } = await getMatch(this.matchId);
    for (const settlement of pendingSettlements) await this.settle(settlement);
  }

  private async settle(settlement: OverSettlement): Promise<void> {
    const { cycle, innings, over, runs, isVoid } = settlement;
    const overFilter = { matchId: this.matchId, cycle, innings, over };
    let scoredCount = 0;

    if (isVoid) {
      await PredictionModel.updateMany(
        { ...overFilter, status: 'accepted' },
        { $set: { status: 'void', points: 0 } },
      );
    } else {
      let batchCount: number;
      do {
        batchCount = await this.scoreBatch(overFilter, runs);
        scoredCount += batchCount;
      } while (batchCount === SETTLEMENT_BATCH);
    }

    await PredictionModel.updateMany(
      {
        matchId: this.matchId,
        cycle: { $lt: cycle },
        status: { $in: ['pending', 'accepted'] },
      },
      { $set: { status: 'void', points: 0 } },
    );
    await MatchModel.updateOne(
      { matchId: this.matchId },
      { $pull: { pendingSettlements: settlement } },
    );

    this.bus.publish({
      type: 'prediction_result',
      matchId: this.matchId,
      cycle,
      innings,
      over,
      actualRuns: isVoid ? null : runs,
      bucket: isVoid ? null : bucketForRuns(runs),
      isVoid,
    });
    if (scoredCount > 0) {
      this.bus.publish({
        type: 'leaderboard',
        matchId: this.matchId,
        leaderboard: await getLeaderboard(this.matchId),
      });
    }
  }

  private async scoreBatch(
    overFilter: Pick<OverSettlement, 'cycle' | 'innings' | 'over'> & { matchId: string },
    runs: number,
  ): Promise<number> {
    return mongoose.connection.transaction(async (session) => {
      const predictions = await PredictionModel.find({ ...overFilter, status: 'accepted' })
        .limit(SETTLEMENT_BATCH)
        .session(session);
      if (predictions.length === 0) return 0;

      await PredictionModel.bulkWrite(
        predictions.map((prediction) => ({
          updateOne: {
            filter: { _id: prediction._id, status: 'accepted' },
            update: {
              $set: {
                status: 'scored',
                actualRuns: runs,
                points: pointsForPrediction(prediction.bucket, runs),
              },
            },
          },
        })),
        { session },
      );
      await LeaderboardModel.bulkWrite(
        predictions.map((prediction) => ({
          updateOne: {
            filter: { matchId: this.matchId, userId: prediction.userId },
            update: {
              $inc: {
                points: pointsForPrediction(prediction.bucket, runs),
                correct: prediction.bucket === bucketForRuns(runs) ? 1 : 0,
                predictions: 1,
              },
            },
            upsert: true,
          },
        })),
        { session },
      );
      return predictions.length;
    }) as Promise<number>;
  }
}
