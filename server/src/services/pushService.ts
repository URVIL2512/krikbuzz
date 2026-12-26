import { type RequestOptions, sendNotification } from 'web-push';
import type { AppliedDelivery } from '../cricket/types.js';
import { playerName, TEAMS } from '../cricket/teams.js';
import type { Env } from '../config/env.js';
import {
  type PushSubscriptionRecord,
  PushSubscriptionModel,
} from '../models/PushSubscription.js';
import { logger } from '../utils/logger.js';

const SEND_CONCURRENCY = 20;
const TRUSTED_PUSH_HOSTS = [
  'fcm.googleapis.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.apple.com',
];

export function isTrustedPushEndpoint(endpoint: string): boolean {
  const url = URL.parse(endpoint);
  return (
    url?.protocol === 'https:' &&
    TRUSTED_PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
  );
}

export class PushService {
  readonly publicKey: string | null = null;
  private readonly options: RequestOptions = { TTL: 60, timeout: 10_000 };

  constructor(
    env: Pick<Env, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>,
    private readonly deliver: typeof sendNotification = sendNotification,
  ) {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return;
    this.publicKey = VAPID_PUBLIC_KEY;
    this.options.vapidDetails = {
      subject: VAPID_SUBJECT,
      publicKey: VAPID_PUBLIC_KEY,
      privateKey: VAPID_PRIVATE_KEY,
    };
  }

  async subscribe(subscription: PushSubscriptionRecord): Promise<void> {
    await PushSubscriptionModel.updateOne(
      { endpoint: subscription.endpoint },
      { $set: subscription },
      { upsert: true },
    );
  }

  async unsubscribe(endpoint: string): Promise<void> {
    await PushSubscriptionModel.deleteOne({ endpoint });
  }

  async notifyWicket(matchId: string, { delivery }: AppliedDelivery, seq: number): Promise<void> {
    if (!this.publicKey || !delivery.dismissal) return;
    const { battingTeam, dismissal, score, wickets, over, ball } = delivery;
    const payload = JSON.stringify({
      title: `Wicket! ${playerName(battingTeam, dismissal.player)} is out`,
      body: `${TEAMS[battingTeam].name} ${score}/${wickets} (${over - 1}.${ball}), ${dismissal.kind}. Simulated match.`,
      tag: `wicket-${seq}`,
      url: '/',
    });
    const subscriptions = await PushSubscriptionModel.find({ matchId })
      .select('endpoint keys')
      .lean<PushSubscriptionRecord[]>();
    for (let start = 0; start < subscriptions.length; start += SEND_CONCURRENCY) {
      const group = subscriptions.slice(start, start + SEND_CONCURRENCY);
      await Promise.all(group.map((subscription) => this.send(subscription, payload)));
    }
  }

  private async send(subscription: PushSubscriptionRecord, payload: string): Promise<void> {
    try {
      const { endpoint, keys } = subscription;
      await this.deliver({ endpoint, keys }, payload, this.options);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await this.unsubscribe(subscription.endpoint);
      else logger.warn({ status }, 'Push notification failed');
    }
  }
}
