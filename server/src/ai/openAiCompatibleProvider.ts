import { AiError, type AiProvider, type AiRequest, type AiResponse } from './provider.js';

interface ChatCompletion {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class OpenAiCompatibleProvider implements AiProvider {
  readonly name: string;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {
    this.name = `compatible:${model}`;
  }

  async generateJson(request: AiRequest): Promise<AiResponse> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: request.maxOutputTokens,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${request.system}\nReply only with JSON matching this schema: ${JSON.stringify(request.jsonSchema)}`,
            },
            { role: 'user', content: request.input },
          ],
        }),
        signal: AbortSignal.timeout(request.timeoutMs),
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      throw new AiError(isTimeout ? 'timeout' : 'failed', 'AI request failed');
    }
    if (!response.ok) {
      throw new AiError(
        response.status === 429 ? 'quota' : 'failed',
        `AI provider responded with status ${response.status}`,
      );
    }
    const completion = (await response.json()) as ChatCompletion;
    const text = completion.choices?.[0]?.message?.content;
    if (!text) throw new AiError('failed', 'AI provider returned no text');
    return {
      text,
      inputTokens: completion.usage?.prompt_tokens ?? 0,
      outputTokens: completion.usage?.completion_tokens ?? 0,
    };
  }
}
