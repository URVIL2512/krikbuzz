import type { AiProvider, AiRequest, AiResponse } from './provider.js';

interface MockDelivery {
  seq: number;
  batter: string;
  bowler: string;
  event: string;
}

function mockAnswer(request: AiRequest): unknown {
  const input = JSON.parse(request.input) as Record<string, unknown>;
  if (Array.isArray(input.deliveries)) {
    return {
      lines: (input.deliveries as MockDelivery[]).map(({ seq, batter, bowler, event }) => ({
        seq,
        text: `${bowler} bowls to ${batter}: ${event}.`,
      })),
    };
  }
  if ('message' in input) {
    const allowed = !/\b(idiot|loser|pathetic)\b/i.test(String(input.message));
    return { allowed, reason: allowed ? 'clean' : 'abusive_language' };
  }
  if ('question' in input) {
    const intent = /top scorer/i.test(String(input.question)) ? 'top_scorer' : 'unsupported';
    return { intent, player: null, team: null, innings: null, over: null };
  }
  return {
    summary: 'A completed innings in this simulated match.',
    highlights: ['Runs were scored.', 'Wickets were taken.', 'The innings was completed.'],
  };
}

export class MockAiProvider implements AiProvider {
  readonly name = 'mock';

  async generateJson(request: AiRequest): Promise<AiResponse> {
    return { text: JSON.stringify(mockAnswer(request)), inputTokens: 0, outputTokens: 0 };
  }
}
