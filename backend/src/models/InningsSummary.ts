import { model, Schema } from 'mongoose';
import type { InningsNumber, TeamCode, TextSource } from '../../../shared/types.js';

export interface InningsFacts {
  battingTeam: string;
  bowlingTeam: string;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  target: number | null;
  fours: number;
  sixes: number;
  extras: number;
  topBatters: { name: string; runs: number; balls: number }[];
  topBowlers: { name: string; wickets: number; runs: number; overs: string }[];
  bestPartnership: { batters: string[]; runs: number; balls: number };
  bestOver: { over: number; runs: number };
  matchResult: string | null;
}

export interface InningsSummary {
  matchId: string;
  cycle: number;
  innings: InningsNumber;
  team: TeamCode;
  scoreText: string;
  facts: InningsFacts;
  status: 'pending' | 'done';
  attempts: number;
  availableAt: Date;
  summary: string;
  highlights: string[];
  source: TextSource;
}

const summarySchema = new Schema<InningsSummary>(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    team: { type: String, required: true },
    scoreText: { type: String, required: true },
    facts: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['pending', 'done'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    availableAt: { type: Date, required: true },
    summary: { type: String, default: '' },
    highlights: { type: [String], default: [] },
    source: { type: String, enum: ['ai', 'fallback'], default: 'fallback' },
  },
  { versionKey: false },
);

summarySchema.index({ matchId: 1, cycle: -1, innings: -1 }, { unique: true });
summarySchema.index({ status: 1, availableAt: 1 });

export const InningsSummaryModel = model<InningsSummary>('InningsSummary', summarySchema);
