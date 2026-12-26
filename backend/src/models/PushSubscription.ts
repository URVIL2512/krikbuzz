import { model, Schema } from 'mongoose';

export interface PushSubscriptionRecord {
  matchId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const subscriptionSchema = new Schema<PushSubscriptionRecord>(
  {
    matchId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  },
  { timestamps: true, versionKey: false },
);

export const PushSubscriptionModel = model<PushSubscriptionRecord>(
  'PushSubscription',
  subscriptionSchema,
);
