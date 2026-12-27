import { create } from 'zustand';
import type { BallEvent, CommentaryEvent, MatchSnapshot } from '../../../shared/types';

const MAX_BALLS = 400;

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface MatchState {
  match: MatchSnapshot | null;
  balls: BallEvent[];
  lastSeq: number;
  connection: ConnectionStatus;
  isSavedCopy: boolean;
  savedAt: number | null;
  loadError: string | null;
  setConnection: (connection: ConnectionStatus) => void;
  setLoadError: (message: string | null) => void;
  loadSaved: (match: MatchSnapshot, balls: BallEvent[], savedAt: number) => void;
  loadSnapshot: (match: MatchSnapshot, balls: BallEvent[]) => void;
  addBall: (ball: BallEvent) => void;
  addOlderBalls: (balls: BallEvent[]) => void;
  refreshMatch: (match: MatchSnapshot) => void;
  updateCommentary: (event: CommentaryEvent) => void;
}

export const useMatchStore = create<MatchState>((set) => ({
  match: null,
  balls: [],
  lastSeq: 0,
  connection: 'connecting',
  isSavedCopy: false,
  savedAt: null,
  loadError: null,
  setConnection: (connection) => set({ connection }),
  setLoadError: (loadError) => set({ loadError }),
  loadSaved: (match, balls, savedAt) =>
    set((state) =>
      state.match ? state : { match, balls, lastSeq: match.seq, isSavedCopy: true, savedAt },
    ),
  loadSnapshot: (match, balls) =>
    set({ match, balls, lastSeq: match.seq, isSavedCopy: false, savedAt: null, loadError: null }),
  addBall: (ball) =>
    set((state) =>
      ball.seq === state.lastSeq + 1
        ? {
            balls: [ball, ...state.balls].slice(0, MAX_BALLS),
            lastSeq: ball.seq,
            ...(ball.match ? { match: ball.match, isSavedCopy: false } : {}),
          }
        : state,
    ),
  addOlderBalls: (older) =>
    set((state) => {
      const oldest = state.balls.at(-1)?.seq ?? Number.POSITIVE_INFINITY;
      return { balls: [...state.balls, ...older.filter((ball) => ball.seq < oldest)] };
    }),
  refreshMatch: (match) =>
    set((state) => (match.seq >= (state.match?.seq ?? 0) ? { match, isSavedCopy: false } : state)),
  updateCommentary: ({ ballSeq, text, source }) =>
    set((state) => ({
      balls: state.balls.map((ball) =>
        ball.seq === ballSeq ? { ...ball, commentary: text, commentarySource: source } : ball,
      ),
    })),
}));
