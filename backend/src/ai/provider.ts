export interface AiRequest {
  system: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  timeoutMs: number;
  maxOutputTokens: number;
}

export interface AiResponse {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  readonly name: string;
  generateJson(request: AiRequest): Promise<AiResponse>;
}

export type AiErrorCode = 'not_configured' | 'budget' | 'quota' | 'timeout' | 'failed' | 'refused';

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
  }
}
