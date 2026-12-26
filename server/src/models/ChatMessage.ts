import { model, Schema, type Types } from 'mongoose';

export interface ChatMessage {
  matchId: string;
  userId: Types.ObjectId;
  userName: string;
  text: string;
  createdAt: Date;
}

const chatSchema = new Schema<ChatMessage>(
  {
    matchId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    text: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

chatSchema.index({ matchId: 1, _id: -1 });

export const ChatMessageModel = model<ChatMessage>('ChatMessage', chatSchema);
