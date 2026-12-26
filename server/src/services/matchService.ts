import type { MatchSnapshot } from '../../../shared/types.js';
import { createMatch } from '../cricket/engine.js';
import { toMatchSnapshot } from '../cricket/snapshot.js';
import { type Match, MatchModel } from '../models/Match.js';
import { SimulatorLeaseModel } from '../models/SimulatorLease.js';
import { HttpError } from '../utils/httpError.js';

export const DEMO_MATCH_ID = 'demo';

export async function ensureDemoMatch(): Promise<void> {
  await MatchModel.updateOne(
    { matchId: DEMO_MATCH_ID },
    {
      $setOnInsert: {
        seq: 0,
        state: createMatch(1, Math.random),
        pendingSettlements: [],
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
  await SimulatorLeaseModel.updateOne(
    { matchId: DEMO_MATCH_ID },
    { $setOnInsert: { owner: 'none', leaseUntil: new Date(0) } },
    { upsert: true },
  );
}

export async function getMatch(matchId: string): Promise<Match> {
  const match = await MatchModel.findOne({ matchId }).lean<Match>();
  if (!match) throw new HttpError(404, 'match_not_found', 'This match does not exist');
  return match;
}

export function snapshotOf(match: Match): MatchSnapshot {
  return toMatchSnapshot(match.matchId, match.state, match.seq, match.updatedAt);
}
