import { EventEmitter } from 'node:events';
import type { Duplex } from 'node:stream';
import type { WebSocket } from 'ws';
import { describe, expect, it, vi } from 'vitest';
import type { BallEvent } from '../../shared/types.js';
import { MatchHub } from '../../backend/src/websocket/matchHub.js';

const ball = (seq: number) => ({ type: 'ball', seq, matchId: 'demo' }) as BallEvent;

class FakeSocket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: number[] = [];
  send = (payload: string) => this.sent.push(JSON.parse(payload).seq);
  close = vi.fn();
  terminate = vi.fn();
  ping = vi.fn();
  cork = vi.fn();
  uncork = vi.fn();
}

function createHub(latest: number) {
  const stored = Array.from({ length: latest }, (_, index) => ball(index + 1));
  const gate = { open: () => {}, promise: Promise.resolve() };
  const hub = new MatchHub(latest, async function* (since, until) {
    for (const entry of stored.filter(({ seq }) => seq > since && seq <= until)) {
      await gate.promise;
      yield entry;
    }
  });
  const commit = (seq: number) => {
    stored.push(ball(seq));
    hub.handleEvent(ball(seq));
  };
  const pauseReads = () => {
    gate.promise = new Promise((resolve) => (gate.open = resolve));
  };
  return { hub, stored, commit, pauseReads, resumeReads: () => gate.open() };
}

const join = (hub: MatchHub, since: number | null) => {
  const socket = new FakeSocket();
  hub.addClient(socket as unknown as WebSocket, socket as unknown as Duplex, since);
  return socket;
};
const range = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

describe('replay ordering', () => {
  it('buffers balls that arrive while the database is being read', async () => {
    const { hub, commit, pauseReads, resumeReads } = createHub(10);
    pauseReads();
    const socket = join(hub, 4);
    commit(11);
    commit(12);
    expect(socket.sent).toEqual([]);
    resumeReads();
    await vi.waitFor(() => expect(socket.sent).toEqual(range(5, 12)));
    commit(13);
    expect(socket.sent).toEqual(range(5, 13));
    hub.close();
  });

  it('reads the database again when more balls arrive than the buffer can hold', async () => {
    const { hub, commit, pauseReads, resumeReads } = createHub(5);
    pauseReads();
    const socket = join(hub, 0);
    for (const seq of range(6, 900)) commit(seq);
    resumeReads();
    await vi.waitFor(() => expect(socket.sent).toHaveLength(900));
    expect(socket.sent).toEqual(range(1, 900));
    hub.close();
  });

  it('ignores duplicate events and fills gaps from the database', async () => {
    const { hub, stored, commit } = createHub(3);
    const socket = join(hub, null);
    await vi.waitFor(() => expect(Reflect.get([...Reflect.get(hub, 'clients')][0], 'isLive')).toBe(true));
    commit(4);
    hub.handleEvent(ball(4));
    stored.push(ball(5), ball(6));
    commit(7);
    await vi.waitFor(() => expect(socket.sent).toEqual([4, 5, 6, 7]));
    hub.close();
  });

  it('disconnects a client that cannot keep up', async () => {
    const { hub, commit } = createHub(1);
    const socket = join(hub, null);
    await vi.waitFor(() => expect(Reflect.get([...Reflect.get(hub, 'clients')][0], 'isLive')).toBe(true));
    socket.bufferedAmount = 10 * 1024 * 1024;
    commit(2);
    expect(socket.terminate).toHaveBeenCalled();
    hub.close();
  });
});
