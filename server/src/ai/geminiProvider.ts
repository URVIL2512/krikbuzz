import {
  ApiError,
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  type ThinkingConfig,
} from '@google/genai';
import { AiError, type AiProvider, type AiRequest, type AiResponse } from './provider.js';

const SAFETY_SETTINGS = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_NONE }));

function lowestThinking(model: string): ThinkingConfig {
  return model.startsWith('gemini-2.5')
    ? { thinkingBudget: 0 }
    : { thinkingLevel: ThinkingLevel.MINIMAL };
}

export class GeminiProvider implements AiProvider {
  readonly name: string;
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.name = `gemini:${model}`;
    this.client = new GoogleGenAI({ apiKey });
  }

  async generateJson(request: AiRequest): Promise<AiResponse> {
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: request.input,
        config: {
          systemInstruction: request.system,
          responseMimeType: 'application/json',
          responseJsonSchema: request.jsonSchema,
          maxOutputTokens: request.maxOutputTokens,
          thinkingConfig: lowestThinking(this.model),
          safetySettings: SAFETY_SETTINGS,
          abortSignal: AbortSignal.timeout(request.timeoutMs),
        },
      });
      if (!response.text) {
        const isBlocked = Boolean(response.promptFeedback?.blockReason);
        throw new AiError(isBlocked ? 'refused' : 'failed', 'Gemini returned no text');
      }
      const usage = response.usageMetadata;
      return {
        text: response.text,
        inputTokens: usage?.promptTokenCount ?? 0,
        outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      };
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (error instanceof ApiError) {
        throw new AiError(
          error.status === 429 ? 'quota' : 'failed',
          `Gemini responded with status ${error.status}`,
        );
      }
      const isTimeout =
        error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      throw new AiError(isTimeout ? 'timeout' : 'failed', 'Gemini request failed');
    }
  }
}
