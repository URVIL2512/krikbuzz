import mongoose from 'mongoose';
import type { InningsNumber } from '../../../shared/types.js';
import { applyDelivery, currentInnings, prepareNextDelivery } from '../cricket/engine.js';
import { generateOutcome } from '../cricket/outcomes.js';
import { OVERS_PER_INNINGS } from '../cricket/rules.js';
import type { AppliedDelivery, RandomSource } from '../cricket/types.js';
import { CommentaryJobModel } from '../models/CommentaryJob.js';
import { DeliveryModel } from '../models/Delivery.js';
import { InningsSummaryModel } from '../models/InningsSummary.js';
import { type Match, MatchModel, type OverSettlement } from '../models/Match.js';
import { SimulatorLeaseModel } from '../models/SimulatorLease.js';
import { HttpError } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';
import type { MatchHub } from '../websocket/matchHub.js';
import { toBallEvent, toDeliveryDocument } from './deliveryStore.js';
import type { EventBus } from './eventBus.js';
import { getMatch, snapshotOf } from './matchService.js';
import { buildInningsFacts } from './summaryFacts.js';

const LEASE_MS = 6000;

export interface SimulatorOptions {
  matchId: string;
  intervalMs: number;
  hub: MatchHub;
  bus: EventBus;
  onBallCommitted: (applied: AppliedDelivery, seq: number) => void;
  random?: RandomSource;
}

export function settlementsFor(applied: AppliedDelivery): OverSettlement[] {
  const { cycle, innings, over } = applied.delivery;
  if (!applied.completedOver && !applied.inningsEnded) return [];
  const playedOver = applied.state.innings[innings - 1].overs[over - 1];
  const settlements: OverSettlement[] = [
    { cycle, innings, over, runs: playedOver.runs, isVoid: false },
  ];
  if (applied.inningsEnded && over < OVERS_PER_INNINGS) {
    settlements.push({ cycle, innings, over: over + 1, runs: 0, isVoid: true });
  }
  return settlements;
}

export class SimulatorService {
  isOwner = false;
  lastCommitMs = 0;
  lastBallAt: Date | null = null;
  private match: Match | null = null;
  private timer: NodeJS.Timeout | null = null;
  private queue: Promise<void> = Promise.resolve();
  private stopped = false;
  private readonly random: RandomSource;

  constructor(private readonly options: SimulatorOptions) {
    this.random = options.random ?? Math.random;
  }

  start(): void {
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.queue;
    if (this.isOwner) {
      await SimulatorLeaseModel.updateOne(
        { matchId: this.options.matchId, owner: this.options.bus.instanceId },
        { $set: { leaseUntil: new Date(0) } },
      );
    }
    this.isOwner = false;
  }

  async playImmediately(count: number): Promise<number> {
    for (let played = 0; played < count; played += 1) {
      await this.enqueue(async () => {
        this.isOwner = !this.stopped && (await this.holdLease());
        if (!this.isOwner) {
          throw new HttpError(503, 'simulator_unavailable', 'This server does not own the simulator');
        }
        await this.playBall();
      });
    }
    return this.options.hub.currentSeq;
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => {});
    return run;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      const startedAt = Date.now();
      this.enqueue(() => this.tick())
        .catch((error) => {
          this.match = null;
          logger.error({ err: error }, 'Simulator tick failed');
        })
        .finally(() => {
          this.schedule(Math.max(0, startedAt + this.options.intervalMs - Date.now()));
        });
    }, delayMs);
  }

  private async tick(): Promise<void> {
    this.isOwner = await this.holdLease();
    if (this.isOwner) {
      await this.playBall();
      return;
    }
    this.match = null;
    const { seq } = await getMatch(this.options.matchId);
    await this.options.hub.syncTo(seq);
  }

  private async holdLease(): Promise<boolean> {
    const { matchId, bus } = this.options;
    const result = await SimulatorLeaseModel.updateOne(
      {
        matchId,
        $or: [{ owner: bus.instanceId }, { $expr: { $lt: ['$leaseUntil', '$$NOW'] } }],
      },
      [{ $set: { owner: bus.instanceId, leaseUntil: { $add: ['$$NOW', LEASE_MS] } } }],
      { updatePipeline: true },
    );
    return result.matchedCount === 1;
  }

  private async playBall(): Promise<void> {
    const { matchId, hub, bus } = this.options;
    if (!this.match) {
      this.match = await getMatch(matchId);
      await hub.syncTo(this.match.seq);
    }

    const previous = this.match;
    const ready = prepareNextDelivery(previous.state, this.random);
    const outcome = generateOutcome(currentInnings(ready), this.random);
    const applied = applyDelivery(ready, outcome, this.random);
    const seq = previous.seq + 1;
    const timestamp = new Date();
    const delivery = toDeliveryDocument(matchId, seq, timestamp, applied.delivery);

    this.match = null;
    await this.commit(previous, applied, delivery);
    this.match = { ...previous, seq, state: applied.state, updatedAt: timestamp };
    this.lastCommitMs = Date.now() - timestamp.getTime();
    this.lastBallAt = timestamp;

    if (ready.cycle !== previous.state.cycle) {
      bus.publish({ type: 'match_reset', matchId, cycle: ready.cycle });
    }
    bus.publish(toBallEvent(delivery));
    bus.publish({
      type: 'score_update',
      matchId,
      ballSeq: seq,
      match: snapshotOf(this.match),
    });
    if (applied.inningsEnded) this.publishInningsEnd(applied);
    this.options.onBallCommitted(applied, seq);
  }

  private publishInningsEnd(applied: AppliedDelivery): void {
    const { matchId, bus } = this.options;
    const { cycle, innings, score, wickets } = applied.delivery;
    bus.publish({
      type: 'innings_end',
      matchId,
      cycle,
      innings,
      scoreText: `${score}/${wickets}`,
    });
    if (applied.state.result) {
      bus.publish({ type: 'match_end', matchId, result: applied.state.result });
    }
  }

  private async commit(
    previous: Match,
    applied: AppliedDelivery,
    delivery: ReturnType<typeof toDeliveryDocument>,
  ): Promise<void> {
    const { matchId, seq, timestamp } = delivery;
    const settlements = settlementsFor(applied);

    await mongoose.connection.transaction(async (session) => {
      const updated = await MatchModel.updateOne(
        { matchId, seq: previous.seq },
        {
          $set: { seq, state: applied.state, updatedAt: timestamp },
          $push: { pendingSettlements: { $each: settlements } },
        },
        { session },
      );
      if (updated.matchedCount !== 1) throw new Error('Another instance advanced the match');

      await DeliveryModel.create([delivery], { session });
      await CommentaryJobModel.create(
        [{ matchId, seq, availableAt: timestamp, createdAt: timestamp }],
        { session },
      );
      if (applied.inningsEnded) {
        const innings: InningsNumber = applied.delivery.innings;
        await InningsSummaryModel.create(
          [
            {
              matchId,
              cycle: applied.delivery.cycle,
              innings,
              team: applied.delivery.battingTeam,
              availableAt: timestamp,
              ...buildInningsFacts(applied.state, innings),
            },
          ],
          { session },
        );
      }
    });
  }
}
