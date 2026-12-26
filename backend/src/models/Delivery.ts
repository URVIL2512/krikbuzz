import { model, Schema } from 'mongoose';
import type {
  DismissalKind,
  ExtraType,
  InningsNumber,
  TeamCode,
} from '../../../shared/types.js';

export interface Delivery {
  matchId: string;
  seq: number;
  cycle: number;
  innings: InningsNumber;
  battingTeam: TeamCode;
  over: number;
  ball: number;
  runs: number;
  batRuns: number;
  extraType?: ExtraType;
  batter: number;
  bowler: number;
  dismissal?: { kind: DismissalKind; player: number; fielder?: number };
  score: number;
  wickets: number;
  timestamp: Date;
  commentary?: string;
}

const dismissalSchema = new Schema(
  { kind: String, player: Number, fielder: Number },
  { _id: false },
);

const deliverySchema = new Schema<Delivery>(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    battingTeam: { type: String, required: true },
    over: { type: Number, required: true },
    ball: { type: Number, required: true },
    runs: { type: Number, required: true },
    batRuns: { type: Number, required: true },
    extraType: String,
    batter: { type: Number, required: true },
    bowler: { type: Number, required: true },
    dismissal: { type: dismissalSchema, default: undefined },
    score: { type: Number, required: true },
    wickets: { type: Number, required: true },
    timestamp: { type: Date, required: true },
    commentary: String,
  },
  { versionKey: false },
);

deliverySchema.index({ matchId: 1, seq: 1 }, { unique: true });

export const DeliveryModel = model<Delivery>('Delivery', deliverySchema);
