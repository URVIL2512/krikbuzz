import { z } from 'zod';
import type { Env } from '../config/env.js';
import { type AiUsage, AiUsageModel } from '../models/AiUsage.js';
import { logger } from '../utils/logger.js';
import { GeminiProvider } from './geminiProvider.js';
import { MockAiProvider } from './mockProvider.js';
import { OpenAiCompatibleProvider } from './openAiCompatibleProvider.js';
import { AiError, type AiProvider } from './provider.js';

const COMMENTARY_BUDGET_SHARE = 0.8;

export type AiPurpose = 'commentary' | 'moderation' | 'question' | 'summary';

export interface GenerateOptions<T extends z.ZodType> {
  purpose: AiPurpose;
  system: string;
  input: unknown;
  schema: T;
  timeoutMs: number;
  maxOutputTokens: number;
}

export function createProvider(env: Env): AiProvider | null {
  if (env.AI_PROVIDER === 'mock') return new MockAiProvider();
  if (env.AI_PROVIDER === 'gemini') {
    return env.GEMINI_API_KEY ? new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL) : null;
  }
  const { AI_COMPATIBLE_URL: url, AI_COMPATIBLE_KEY: key, AI_COMPATIBLE_MODEL: model } = env;
  return url && key && model ? new OpenAiCompatibleProvider(url, key, model) : null;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export class AiClient {
  constructor(
    private readonly provider: AiProvider | null,
    private readonly dailyRequestLimit: number,
  ) {}

  get isConfigured(): boolean {
    return this.provider !== null;
  }

  get providerName(): string {
    return this.provider?.name ?? 'none';
  }

  async generate<T extends z.ZodType>(options: GenerateOptions<T>): Promise<z.infer<T>> {
    if (!this.provider) throw new AiError('not_configured', 'No AI provider is configured');
    await this.reserveRequest(options.purpose);
    try {
      const { $schema, ...jsonSchema } = z.toJSONSchema(options.schema);
      const response = await this.provider.generateJson({
        system: options.system,
        input: JSON.stringify(options.input),
        jsonSchema,
        timeoutMs: options.timeoutMs,
        maxOutputTokens: options.maxOutputTokens,
      });
      this.recordUsage({
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
      });
      return this.parse(options.schema, response.text);
    } catch (error) {
      this.recordUsage({ failures: 1 });
      throw error;
    }
  }

  async getUsage(): Promise<(AiUsage & { limit: number }) | null> {
    const usage = await AiUsageModel.findOne({ day: today() }).select('-_id').lean<AiUsage>();
    return usage ? { ...usage, limit: this.dailyRequestLimit } : null;
  }

  private parse<T extends z.ZodType>(schema: T, text: string): z.infer<T> {
    try {
      return schema.parse(JSON.parse(text));
    } catch {
      throw new AiError('failed', 'AI response did not match the expected structure');
    }
  }

  private async reserveRequest(purpose: AiPurpose): Promise<void> {
    const share = purpose === 'commentary' ? COMMENTARY_BUDGET_SHARE : 1;
    const day = today();
    const usage = await AiUsageModel.findOne({ day }).select('requests').lean<AiUsage>();
    if ((usage?.requests ?? 0) >= this.dailyRequestLimit * share) {
      throw new AiError('budget', 'The daily AI request budget is used up');
    }
    await AiUsageModel.updateOne(
      { day },
      { $inc: { requests: 1, [`byPurpose.${purpose}`]: 1 } },
      { upsert: true },
    );
  }

  private recordUsage(increments: Partial<Record<keyof AiUsage, number>>): void {
    AiUsageModel.updateOne({ day: today() }, { $inc: increments }, { upsert: true }).catch(
      (error) => logger.warn({ err: error }, 'Could not record AI usage'),
    );
  }
}
