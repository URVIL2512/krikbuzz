import { z } from 'zod';
import type { AiClient } from '../ai/aiClient.js';
import { isCommentaryGrounded } from '../ai/grounding.js';
import { AiError } from '../ai/provider.js';
import type { BallEvent } from '../../../shared/types.js';
import { type CommentaryJob, CommentaryJobModel } from '../models/CommentaryJob.js';
import { type Delivery, DeliveryModel } from '../models/Delivery.js';
import { logger } from '../utils/logger.js';
import { toBallEvent } from './deliveryStore.js';
import type { EventBus } from './eventBus.js';

const MAX_BATCH = 20;
const MAX_CONCURRENT_BATCHES = 2;
const IDLE_WAIT_MS = 40_000;
const CLAIM_MS = 30_000;
const MAX_ATTEMPTS = 4;
const QUOTA_PAUSE_MS = 60_000;
const REQUEST_TIMEOUT_MS = 12_000;

export const commentarySchema = z.object({
  lines: z.array(z.object({ seq: z.number(), text: z.string() })),
});

export const COMMENTARY_PROMPT = `You write live cricket commentary for a simulated match.
For every delivery in the input, write exactly one natural line of at most 16 words and return it with the same seq.
Use the surname of the batter or bowler. For a wicket, name the player who is out and say how.
State only the event given in the input. For a four say four or boundary, for a six say six, for a wide say wide, for a no-ball say no-ball.
Never mention shot types, shot direction, fielding positions, delivery type, ball speed, crowd, injuries, records, score or any number that is not the runs of that delivery.
Vary the wording between lines.`;

const BOUNDARIES: Record<number, string> = { 4: 'four', 6: 'six' };

export function describeForAi(ball: BallEvent) {
  const { seq, batsman: batter, bowler, runs, isWicket, dismissal, extraType } = ball;
  const runText = `${runs} run${runs === 1 ? '' : 's'}`;
  const event = dismissal
    ? `wicket, ${dismissal.playerOut} out ${dismissal.kind}`
    : extraType
      ? `${extraType}, ${runText}`
      : (BOUNDARIES[runs] ?? runText);
  return { seq, batter, bowler, runs, isWicket, event };
}

export class CommentaryService {
  private readonly activeBatches = new Set<Promise<void>>();
  private pausedUntil = 0;

  constructor(
    private readonly options: {
      matchId: string;
      ai: AiClient;
      bus: EventBus;
      hasViewers: () => boolean;
      activeWaitMs: number;
      generateWhenIdle: boolean;
    },
  ) {}

  async tick(): Promise<void> {
    const { ai, hasViewers, activeWaitMs, generateWhenIdle } = this.options;
    if (!ai.isConfigured || Date.now() < this.pausedUntil) return;
    if (this.activeBatches.size >= MAX_CONCURRENT_BATCHES) return;
    if (!hasViewers() && !generateWhenIdle) return;

    const jobs = await this.claimBatch(hasViewers() ? activeWaitMs : IDLE_WAIT_MS);
    if (jobs.length === 0) return;
    const batch = this.processBatch(jobs)
      .catch((error) => logger.error({ err: error }, 'Commentary batch failed'))
      .finally(() => this.activeBatches.delete(batch));
    this.activeBatches.add(batch);
  }

  async waitUntilIdle(): Promise<void> {
    await Promise.all(this.activeBatches);
  }

  private async claimBatch(maxWaitMs: number): Promise<CommentaryJob[]> {
    const now = Date.now();
    const jobs = await CommentaryJobModel.find({
      matchId: this.options.matchId,
      availableAt: { $lte: new Date(now) },
    })
      .sort({ seq: 1 })
      .limit(MAX_BATCH)
      .lean<CommentaryJob[]>();

    const isReady =
      jobs.length === MAX_BATCH || (jobs[0] && now - jobs[0].createdAt.getTime() >= maxWaitMs);
    if (!isReady) return [];
    await this.reschedule(jobs, CLAIM_MS, 0);
    return jobs;
  }

  private async processBatch(jobs: CommentaryJob[]): Promise<void> {
    const seqs = jobs.map((job) => job.seq);
    const deliveries = await DeliveryModel.find({
      matchId: this.options.matchId,
      seq: { $in: seqs },
    }).lean<Delivery[]>();
    const balls = deliveries.map(toBallEvent);

    let lines: Map<number, string>;
    try {
      const response = await this.options.ai.generate({
        purpose: 'commentary',
        system: COMMENTARY_PROMPT,
        input: { deliveries: balls.map(describeForAi) },
        schema: commentarySchema,
        timeoutMs: REQUEST_TIMEOUT_MS,
        maxOutputTokens: 120 + balls.length * 60,
      });
      lines = new Map(response.lines.map((line) => [line.seq, line.text.trim()]));
    } catch (error) {
      await this.handleFailure(jobs, error);
      return;
    }

    const accepted = balls.filter((ball) => {
      const text = lines.get(ball.seq);
      return text !== undefined && isCommentaryGrounded(text, ball);
    });
    await this.saveLines(accepted, lines);

    const acceptedSeqs = new Set(accepted.map((ball) => ball.seq));
    await this.retry(jobs.filter((job) => !acceptedSeqs.has(job.seq)));
  }

  private async saveLines(balls: BallEvent[], lines: Map<number, string>): Promise<void> {
    if (balls.length === 0) return;
    const { matchId, bus } = this.options;
    await DeliveryModel.bulkWrite(
      balls.map((ball) => ({
        updateOne: {
          filter: { matchId, seq: ball.seq },
          update: { $set: { commentary: lines.get(ball.seq) } },
        },
      })),
    );
    await CommentaryJobModel.deleteMany({ matchId, seq: { $in: balls.map((ball) => ball.seq) } });
    for (const ball of balls) {
      bus.publish({
        type: 'commentary',
        matchId,
        ballSeq: ball.seq,
        text: lines.get(ball.seq)!,
        source: 'ai',
      });
    }
  }

  private async handleFailure(jobs: CommentaryJob[], error: unknown): Promise<void> {
    const code = error instanceof AiError ? error.code : 'failed';
    logger.warn({ code, deliveries: jobs.length }, 'Commentary generation failed');
    if (code === 'quota' || code === 'budget') {
      this.pausedUntil = Date.now() + QUOTA_PAUSE_MS;
      await this.reschedule(jobs, QUOTA_PAUSE_MS, 0);
      return;
    }
    await this.retry(jobs);
  }

  private async retry(jobs: CommentaryJob[]): Promise<void> {
    const exhausted = jobs.filter((job) => job.attempts + 1 >= MAX_ATTEMPTS);
    const remaining = jobs.filter((job) => job.attempts + 1 < MAX_ATTEMPTS);
    if (exhausted.length > 0) {
      await CommentaryJobModel.deleteMany({
        matchId: this.options.matchId,
        seq: { $in: exhausted.map((job) => job.seq) },
      });
    }
    if (remaining.length > 0) {
      const highestAttempts = Math.max(...remaining.map((job) => job.attempts));
      await this.reschedule(remaining, 2000 * 2 ** highestAttempts, 1);
    }
  }

  private async reschedule(
    jobs: CommentaryJob[],
    delayMs: number,
    attempts: number,
  ): Promise<void> {
    await CommentaryJobModel.updateMany(
      { matchId: this.options.matchId, seq: { $in: jobs.map((job) => job.seq) } },
      { $set: { availableAt: new Date(Date.now() + delayMs) }, $inc: { attempts } },
    );
  }
}
