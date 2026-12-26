import { model, Schema } from 'mongoose';

export const COMMENTARY_JOB_TTL_SECONDS = 15 * 60;

export interface CommentaryJob {
  matchId: string;
  seq: number;
  attempts: number;
  availableAt: Date;
  createdAt: Date;
}

const jobSchema = new Schema<CommentaryJob>(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    attempts: { type: Number, default: 0 },
    availableAt: { type: Date, required: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false },
);

jobSchema.index({ matchId: 1, seq: 1 }, { unique: true });
jobSchema.index({ createdAt: 1 }, { expireAfterSeconds: COMMENTARY_JOB_TTL_SECONDS });

export const CommentaryJobModel = model<CommentaryJob>('CommentaryJob', jobSchema);
