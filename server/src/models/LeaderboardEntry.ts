import { model, Schema, type Types } from 'mongoose';

export interface LeaderboardEntry {
  matchId: string;
  userId: Types.ObjectId;
  points: number;
  correct: number;
  predictions: number;
}

const leaderboardSchema = new Schema<LeaderboardEntry>(
  {
    matchId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    points: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    predictions: { type: Number, default: 0 },
  },
  { versionKey: false },
);

leaderboardSchema.index({ matchId: 1, userId: 1 }, { unique: true });
leaderboardSchema.index({ matchId: 1, points: -1, correct: -1, predictions: 1, userId: 1 });

export const LeaderboardModel = model<LeaderboardEntry>('LeaderboardEntry', leaderboardSchema);
