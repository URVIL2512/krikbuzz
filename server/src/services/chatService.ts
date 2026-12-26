import type { Types } from 'mongoose';
import type { ChatMessageView } from '../../../shared/types.js';
import { enforceRateLimit } from '../middleware/rateLimit.js';
import { type ChatMessage, ChatMessageModel } from '../models/ChatMessage.js';
import type { UserDocument } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import type { EventBus } from './eventBus.js';
import type { ModerationService } from './moderationService.js';
import type { RateLimiter } from './rateLimiter.js';

export const CHAT_LIMIT = 5;
export const CHAT_WINDOW_MS = 10_000;

type StoredMessage = ChatMessage & { _id: Types.ObjectId };

function toChatView(message: StoredMessage): ChatMessageView {
  return {
    id: String(message._id),
    matchId: message.matchId,
    userId: String(message.userId),
    userName: message.userName,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
}

export class ChatService {
  constructor(
    private readonly limiter: RateLimiter,
    private readonly moderation: ModerationService,
    private readonly bus: EventBus,
  ) {}

  async send(matchId: string, user: UserDocument, text: string): Promise<ChatMessageView> {
    await enforceRateLimit(this.limiter, `chat:${user.id}`, CHAT_LIMIT, CHAT_WINDOW_MS);
    const verdict = await this.moderation.check(text);
    if (!verdict.allowed) {
      throw new HttpError(
        422,
        'message_blocked',
        'This message was blocked because it breaks the chat rules',
        { reason: verdict.reason },
      );
    }
    const stored = await ChatMessageModel.create({
      matchId,
      userId: user._id,
      userName: user.name,
      text,
    });
    const message = toChatView(stored);
    this.bus.publish({ type: 'chat', matchId, message });
    return message;
  }

  async history(
    matchId: string,
    limit: number,
    beforeId?: string,
  ): Promise<{ messages: ChatMessageView[]; hasMore: boolean }> {
    const filter = beforeId ? { matchId, _id: { $lt: beforeId } } : { matchId };
    const stored = await ChatMessageModel.find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean<StoredMessage[]>();
    const messages = stored.slice(0, limit).reverse().map(toChatView);
    return { messages, hasMore: stored.length > limit };
  }
}
