import { WebSocket } from 'ws';
import type { ServerEvent } from '../shared/types.js';

const baseUrl = (process.argv[2] ?? 'http://localhost:5000').replace(/\/$/, '');
const clientCount = Number(process.argv[3] ?? 50);
const ballsToObserve = Number(process.argv[4] ?? 30);
const MAX_LATENCY_MS = 1000;
const STALL_TIMEOUT_MS = 15_000;

interface Sample {
  seq: number;
  createdAt: number;
  receivedAt: number;
}

async function measureClockOffset(): Promise<{ offset: number; uncertainty: number }> {
  let best = { offset: 0, uncertainty: Number.POSITIVE_INFINITY };
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const sentAt = Date.now();
    const response = await fetch(`${baseUrl}/api/time`);
    const { now } = (await response.json()) as { now: number };
    const receivedAt = Date.now();
    const uncertainty = (receivedAt - sentAt) / 2;
    if (uncertainty < best.uncertainty) {
      best = { offset: now - (sentAt + receivedAt) / 2, uncertainty };
    }
  }
  return best;
}

async function connect(since: number): Promise<{ socket: WebSocket; samples: Sample[] }> {
  const socketUrl = `${baseUrl.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;
  const samples: Sample[] = [];
  const socket = new WebSocket(socketUrl);
  socket.on('message', (data) => {
    const receivedAt = Date.now();
    const event = JSON.parse(data.toString()) as ServerEvent;
    if (event.type === 'ball') {
      samples.push({ seq: event.seq, createdAt: Date.parse(event.timestamp), receivedAt });
    }
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return { socket, samples };
}

function percentile(sorted: number[], fraction: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

async function latestSeq(): Promise<number> {
  const response = await fetch(`${baseUrl}/api/matches`);
  const { matches } = (await response.json()) as { matches: { id: string; seq: number }[] };
  return matches.find((match) => match.id === 'demo')!.seq;
}

const clock = await measureClockOffset();
const since = await latestSeq();
const clients = await Promise.all(Array.from({ length: clientCount }, () => connect(since)));
const firstSeq = (await latestSeq()) + 1;
const lastSeq = firstSeq + ballsToObserve - 1;
console.log(`Connected ${clients.length} clients to ${baseUrl}, observing balls ${firstSeq} to ${lastSeq}`);

let lastProgress = Date.now();
let progressSeq = 0;
while (clients.some(({ samples }) => (samples.at(-1)?.seq ?? 0) < lastSeq)) {
  await new Promise((resolve) => setTimeout(resolve, 100));
  const newest = Math.max(...clients.map(({ samples }) => samples.at(-1)?.seq ?? 0));
  if (newest > progressSeq) {
    progressSeq = newest;
    lastProgress = Date.now();
  }
  if (Date.now() - lastProgress > STALL_TIMEOUT_MS) {
    console.error('The feed stopped before the test finished');
    break;
  }
}
for (const { socket } of clients) socket.terminate();

let missing = 0;
let duplicates = 0;
let outOfOrder = 0;
const latencies: number[] = [];

for (const { samples } of clients) {
  const seqs = samples.map((sample) => sample.seq);
  const unique = new Set(seqs);
  duplicates += seqs.length - unique.size;
  outOfOrder += seqs.filter((seq, index) => index > 0 && seq < seqs[index - 1]).length;
  for (let seq = since + 1; seq <= lastSeq; seq += 1) if (!unique.has(seq)) missing += 1;
  for (const sample of samples) {
    if (sample.seq >= firstSeq && sample.seq <= lastSeq) {
      latencies.push(sample.receivedAt + clock.offset - sample.createdAt);
    }
  }
}

latencies.sort((a, b) => a - b);
const round = (value: number) => Math.round(value * 10) / 10;
const maximum = latencies.at(-1) ?? Number.POSITIVE_INFINITY;
const report = {
  target: baseUrl,
  finishedAt: new Date().toISOString(),
  clients: clientCount,
  observedBalls: ballsToObserve,
  liveSamples: latencies.length,
  missing,
  duplicates,
  outOfOrder,
  latencyMs: {
    minimum: round(latencies[0]),
    average: round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length),
    p95: round(percentile(latencies, 0.95)),
    p99: round(percentile(latencies, 0.99)),
    maximum: round(maximum),
  },
  clockUncertaintyMs: round(clock.uncertainty),
};
console.log(JSON.stringify(report, null, 2));

const passed =
  missing + duplicates + outOfOrder === 0 &&
  latencies.length === clientCount * ballsToObserve &&
  maximum + clock.uncertainty < MAX_LATENCY_MS;
console.log(passed ? 'PASSED' : 'FAILED');
process.exit(passed ? 0 : 1);
