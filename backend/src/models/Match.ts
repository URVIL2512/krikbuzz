import { model, Schema } from 'mongoose';
import type { InningsNumber } from '../../../shared/types.js';
import type { MatchState } from '../cricket/types.js';

export interface OverSettlement {
  cycle: number;
  innings: InningsNumber;
  over: number;
  runs: number;
  isVoid: boolean;
}

export interface Match {
  matchId: string;
  seq: number;
  state: MatchState;
  pendingSettlements: OverSettlement[];
  updatedAt: Date;
}

const matchSchema = new Schema<Match>(
  {
    matchId: { type: String, required: true, unique: true },
    seq: { type: Number, required: true },
    state: { type: Schema.Types.Mixed, required: true },
    pendingSettlements: { type: [Schema.Types.Mixed], default: [] } as never,
    updatedAt: { type: Date, required: true },
  },
  { versionKey: false, minimize: false },
);

export const MatchModel = model<Match>('Match', matchSchema);
