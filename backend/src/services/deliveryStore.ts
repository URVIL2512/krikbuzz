import type { BallEvent, Dismissal } from '../../../shared/types.js';
import { describeDelivery } from '../cricket/commentary.js';
import { otherTeam, playerName } from '../cricket/teams.js';
import type { DeliveryRecord } from '../cricket/types.js';
import { type Delivery, DeliveryModel } from '../models/Delivery.js';

const READ_BATCH_SIZE = 1000;

export function toDeliveryDocument(
  matchId: string,
  seq: number,
  timestamp: Date,
  record: DeliveryRecord,
): Delivery {
  const document: Delivery = {
    matchId,
    seq,
    cycle: record.cycle,
    innings: record.innings,
    battingTeam: record.battingTeam,
    over: record.over,
    ball: record.ball,
    runs: record.runs,
    batRuns: record.batRuns,
    batter: record.batter,
    bowler: record.bowler,
    score: record.score,
    wickets: record.wickets,
    timestamp,
  };
  if (record.extraType) document.extraType = record.extraType;
  if (record.dismissal) document.dismissal = record.dismissal;
  return document;
}

export function toBallEvent(delivery: Delivery): BallEvent {
  const { battingTeam, extraType = null } = delivery;
  const bowlingTeam = otherTeam(battingTeam);
  let dismissal: Dismissal | null = null;
  if (delivery.dismissal) {
    const { kind, player, fielder } = delivery.dismissal;
    dismissal = { kind, playerOut: playerName(battingTeam, player) };
    if (typeof fielder === 'number') dismissal.fielder = playerName(bowlingTeam, fielder);
  }
  const facts = {
    runs: delivery.runs,
    batRuns: delivery.batRuns,
    extraRuns: delivery.runs - delivery.batRuns,
    extraType,
    batsman: playerName(battingTeam, delivery.batter),
    bowler: playerName(bowlingTeam, delivery.bowler),
    dismissal,
  };
  return {
    type: 'ball',
    seq: delivery.seq,
    matchId: delivery.matchId,
    cycle: delivery.cycle,
    innings: delivery.innings,
    over: delivery.over,
    ball: delivery.ball,
    ...facts,
    isWicket: dismissal !== null,
    isLegal: extraType !== 'wide' && extraType !== 'no-ball',
    score: delivery.score,
    wickets: delivery.wickets,
    commentary: delivery.commentary ?? describeDelivery(facts),
    commentarySource: delivery.commentary ? 'ai' : 'fallback',
    timestamp: delivery.timestamp.toISOString(),
  };
}

export async function* readBalls(
  matchId: string,
  since: number,
  until: number = Number.MAX_SAFE_INTEGER,
): AsyncGenerator<BallEvent> {
  const cursor = DeliveryModel.find({ matchId, seq: { $gt: since, $lte: until } })
    .sort({ seq: 1 })
    .lean<Delivery[]>()
    .cursor({ batchSize: READ_BATCH_SIZE });
  for await (const delivery of cursor) yield toBallEvent(delivery as unknown as Delivery);
}

export async function readRecentBalls(
  matchId: string,
  before: number,
  limit: number,
): Promise<BallEvent[]> {
  const deliveries = await DeliveryModel.find({ matchId, seq: { $lt: before } })
    .sort({ seq: -1 })
    .limit(limit)
    .lean<Delivery[]>();
  return deliveries.map(toBallEvent);
}
