import type { BallEvent, MatchSnapshot, ServerEvent } from '../../../shared/types';
import { useMatchStore } from '../store/matchStore';
import { api, errorMessage } from './api';
import { loadSavedMatch, saveMatch } from './offlineStore';

const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 15_000;
const SILENCE_LIMIT_MS = 12_000;
const SNAPSHOT_AFTER_MS = 5 * 60_000;
const SAVE_EVERY_MS = 10_000;
const SAVED_BALLS = 60;
const SCORE_REFRESH_MS = 8_000;

type EventListener = (event: ServerEvent) => void;

export function reconnectDelay(attempt: number, random = Math.random): number {
  const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return ceiling / 2 + (random() * ceiling) / 2;
}

export class MatchFeed {
  private socket: WebSocket | null = null;
  private retryTimer: number | undefined;
  private watchdog: number | undefined;
  private scoreRefresh: number | undefined;
  private attempts = 0;
  private lastMessageAt = 0;
  private lastSavedAt = 0;
  private recovery: Promise<void> | null = null;
  private isRunning = false;

  constructor(private readonly onEvent: EventListener) {}

  start(): void {
    this.isRunning = true;
    window.addEventListener('online', this.reconnectNow);
    window.addEventListener('offline', this.handleOffline);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.watchdog = window.setInterval(this.checkSilence, 3000);
    this.scoreRefresh = window.setInterval(this.refreshScoreboard, SCORE_REFRESH_MS);
    this.restoreSavedMatch().finally(() => {
      if (this.isRunning) this.connect();
    });
  }

  stop(): void {
    this.isRunning = false;
    window.removeEventListener('online', this.reconnectNow);
    window.removeEventListener('offline', this.handleOffline);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.clearInterval(this.watchdog);
    window.clearInterval(this.scoreRefresh);
    window.clearTimeout(this.retryTimer);
    this.closeSocket();
  }

  reconnectNow = (): void => {
    if (!this.isRunning) return;
    this.attempts = 0;
    window.clearTimeout(this.retryTimer);
    this.closeSocket();
    this.connect();
  };

  private async restoreSavedMatch(): Promise<void> {
    const saved = await loadSavedMatch().catch(() => undefined);
    if (saved) useMatchStore.getState().loadSaved(saved.match, saved.balls, saved.savedAt);
  }

  private async connect(): Promise<void> {
    const store = useMatchStore.getState();
    if (!navigator.onLine) {
      store.setConnection('offline');
      return;
    }
    store.setConnection(this.lastMessageAt === 0 ? 'connecting' : 'reconnecting');

    const isFresh = Date.now() - this.lastMessageAt < SNAPSHOT_AFTER_MS;
    if (!store.match || store.isSavedCopy || !isFresh) {
      try {
        const { match, balls } = await api<{ match: MatchSnapshot; balls: BallEvent[] }>(
          '/matches/demo',
        );
        if (!this.isRunning) return;
        store.loadSnapshot(match, balls);
        this.lastSavedAt = 0;
        this.saveForOffline();
      } catch (error) {
        store.setLoadError(errorMessage(error));
        this.scheduleReconnect();
        return;
      }
    }
    this.openSocket();
  }

  private openSocket(): void {
    this.closeSocket();
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const since = useMatchStore.getState().lastSeq;
    const socket = new WebSocket(
      `${protocol}://${window.location.host}/ws?matchId=demo&since=${since}`,
    );
    this.socket = socket;
    this.lastMessageAt = Date.now();
    socket.onopen = () => {
      this.attempts = 0;
      this.lastMessageAt = Date.now();
      useMatchStore.getState().setConnection('live');
    };
    socket.onmessage = (message) => {
      this.lastMessageAt = Date.now();
      this.handleEvent(JSON.parse(message.data) as ServerEvent);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.scheduleReconnect();
    };
  }

  private closeSocket(): void {
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private scheduleReconnect(): void {
    if (!this.isRunning) return;
    useMatchStore.getState().setConnection(navigator.onLine ? 'reconnecting' : 'offline');
    window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.connect(), reconnectDelay(this.attempts));
    this.attempts += 1;
  }

  private handleEvent(event: ServerEvent): void {
    const store = useMatchStore.getState();
    if (event.type === 'ball') {
      if (event.seq <= store.lastSeq) return;
      if (event.seq > store.lastSeq + 1) {
        this.recoverMissedBalls();
        return;
      }
      store.addBall(event);
      if (event.match) this.saveForOffline();
    }
    if (event.type === 'commentary') store.updateCommentary(event);
    this.onEvent(event);
  }

  private recoverMissedBalls(): void {
    this.recovery ??= api<{ balls: BallEvent[] }>(
      `/matches/demo/balls?since=${useMatchStore.getState().lastSeq}`,
    )
      .then(({ balls }) => {
        balls.forEach((ball) => useMatchStore.getState().addBall(ball));
      })
      .catch(() => this.reconnectNow())
      .finally(() => {
        this.recovery = null;
      });
  }

  private saveForOffline(): void {
    if (Date.now() - this.lastSavedAt < SAVE_EVERY_MS) return;
    this.lastSavedAt = Date.now();
    const { match, balls } = useMatchStore.getState();
    if (!match) return;
    saveMatch({ match, balls: balls.slice(0, SAVED_BALLS), savedAt: Date.now() }).catch(() => {});
  }

  private handleOffline = (): void => {
    window.clearTimeout(this.retryTimer);
    this.closeSocket();
    useMatchStore.getState().setConnection('offline');
  };

  private handleVisibility = (): void => {
    if (document.visibilityState === 'visible' && !this.socket) this.reconnectNow();
  };

  private checkSilence = (): void => {
    if (this.socket && Date.now() - this.lastMessageAt > SILENCE_LIMIT_MS) this.reconnectNow();
  };

  // Safety-net poll: the WebSocket push is the primary, sub-second path, but this
  // periodically re-fetches the match snapshot so the scoreboard self-heals within
  // one cycle if a push is ever lost for reasons outside the socket's own lifecycle.
  private refreshScoreboard = (): void => {
    if (!this.isRunning || !navigator.onLine) return;
    api<{ match: MatchSnapshot }>('/matches/demo')
      .then(({ match }) => useMatchStore.getState().refreshMatch(match))
      .catch(() => {});
  };
}
