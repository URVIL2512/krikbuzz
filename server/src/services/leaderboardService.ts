import type { Types } from 'mongoose';
import type { LeaderboardRow } from '../../../shared/types.js';
import { type LeaderboardEntry, LeaderboardModel } from '../models/LeaderboardEntry.js';

export const LEADERBOARD_SIZE = 50;
const RANK_ORDER = { points: -1, correct: -1, predictions: 1, userId: 1 } as const;

type PopulatedEntry = Omit<LeaderboardEntry, 'userId'> & {
  userId: { _id: Types.ObjectId; name: string } | null;
};

function toRow(entry: PopulatedEntry, rank: number): LeaderboardRow {
  return {
    rank,
    userId: String(entry.userId?._id ?? ''),
    name: entry.userId?.name ?? 'Former fan',
    points: entry.points,
    correct: entry.correct,
    predictions: entry.predictions,
    accuracy:
      entry.predictions === 0 ? 0 : Math.round((entry.correct * 1000) / entry.predictions) / 10,
  };
}

export async function getLeaderboard(
  matchId: string,
  limit = LEADERBOARD_SIZE,
): Promise<LeaderboardRow[]> {
  const entries = await LeaderboardModel.find({ matchId })
    .sort(RANK_ORDER)
    .limit(limit)
    .populate('userId', 'name')
    .lean<PopulatedEntry[]>();
  return entries.map((entry, index) => toRow(entry, index + 1));
}

export async function getUserStanding(
  matchId: string,
  userId: Types.ObjectId,
): Promise<LeaderboardRow | null> {
  const entry = await LeaderboardModel.findOne({ matchId, userId })
    .populate('userId', 'name')
    .lean<PopulatedEntry>();
  if (!entry) return null;
  const { points, correct, predictions } = entry;
  const ahead = await LeaderboardModel.countDocuments({
    matchId,
    $or: [
      { points: { $gt: points } },
      { points, correct: { $gt: correct } },
      { points, correct, predictions: { $lt: predictions } },
      { points, correct, predictions, userId: { $lt: userId } },
    ],
  });
  return toRow(entry, ahead + 1);
}
