import { model, Schema } from 'mongoose';

export interface AiUsage {
  day: string;
  requests: number;
  failures: number;
  inputTokens: number;
  outputTokens: number;
  byPurpose: Record<string, number>;
}

const usageSchema = new Schema<AiUsage>(
  {
    day: { type: String, required: true, unique: true },
    requests: { type: Number, default: 0 },
    failures: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    byPurpose: { type: Schema.Types.Mixed, default: {} },
  },
  { versionKey: false },
);

export const AiUsageModel = model<AiUsage>('AiUsage', usageSchema);
