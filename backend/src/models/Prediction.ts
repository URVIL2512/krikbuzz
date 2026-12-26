import { model, Schema, type Types } from 'mongoose';
import type {
  InningsNumber,
  PredictionBucket,
  PredictionStatus,
} from '../../../shared/types.js';

export interface Prediction {
  matchId: string;
  cycle: number;
  innings: InningsNumber;
  over: number;
  userId: Types.ObjectId;
  bucket: PredictionBucket;
  status: PredictionStatus;
  points: number | null;
  actualRuns: number | null;
  createdAt: Date;
}

const predictionSchema = new Schema<Prediction>(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    bucket: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'scored', 'void'],
      default: 'pending',
    },
    points: { type: Number, default: null },
    actualRuns: { type: Number, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

predictionSchema.index(
  { matchId: 1, cycle: 1, innings: 1, over: 1, userId: 1 },
  { unique: true },
);
predictionSchema.index({ matchId: 1, userId: 1, createdAt: -1 });

export const PredictionModel = model<Prediction>('Prediction', predictionSchema);
