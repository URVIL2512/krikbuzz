import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import type { MatchHub } from './matchHub.js';

const MAX_INCOMING_BYTES = 1024;
const MAX_CONNECTIONS = 10_000;

function rejectUpgrade(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function attachSocketServer(server: Server, hubs: Map<string, MatchHub>): WebSocketServer {
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_INCOMING_BYTES,
    perMessageDeflate: false,
  });

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const url = new URL(request.url ?? '/', 'http://localhost');
    const hub = hubs.get(url.searchParams.get('matchId') ?? '');
    const since = url.searchParams.get('since');

    if (url.pathname !== '/ws' || !hub) return rejectUpgrade(socket, '404 Not Found');
    if (since !== null && !/^\d{1,15}$/.test(since)) {
      return rejectUpgrade(socket, '400 Bad Request');
    }
    if (sockets.clients.size >= MAX_CONNECTIONS) {
      return rejectUpgrade(socket, '503 Service Unavailable');
    }
    sockets.handleUpgrade(request, socket, head, (webSocket) => {
      hub.addClient(webSocket, socket, since === null ? null : Number(since));
    });
  });

  return sockets;
}
