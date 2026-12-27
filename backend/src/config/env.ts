import { z } from 'zod';

const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);
const optionalText = z.preprocess(emptyToUndefined, z.string().trim().optional());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(65535).default(5000)),
    TRUST_PROXY_HOPS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(5).default(0),
    ),
    LOG_LEVEL: z.preprocess(emptyToUndefined, z.string().default('info')),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must contain at least 32 characters'),
    JWT_EXPIRES_IN: z.preprocess(
      emptyToUndefined,
      z.string().regex(/^\d+[smhd]$/, 'Use a value such as 30m or 2h').default('2h'),
    ),
    SIMULATION_INTERVAL_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(50).max(60_000).default(2000),
    ),
    AI_PROVIDER: z.preprocess(
      emptyToUndefined,
      z.enum(['gemini', 'openai-compatible', 'mock']).default('gemini'),
    ),
    GEMINI_API_KEY: optionalText,
    GEMINI_MODEL: z.preprocess(emptyToUndefined, z.string().default('gemini-3.5-flash-lite')),
    AI_COMPATIBLE_URL: optionalText,
    AI_COMPATIBLE_KEY: optionalText,
    AI_COMPATIBLE_MODEL: optionalText,
    AI_DAILY_REQUEST_LIMIT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).default(12000),
    ),
    AI_COMMENTARY_WAIT_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1000).max(60_000).default(6000),
    ),
    AI_IDLE_COMMENTARY: z.preprocess(
      emptyToUndefined,
      z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
    ),
    REDIS_URL: optionalText,
    VAPID_PUBLIC_KEY: optionalText,
    VAPID_PRIVATE_KEY: optionalText,
    VAPID_SUBJECT: optionalText,
  })
  .refine((env) => env.AI_PROVIDER !== 'mock' || env.NODE_ENV === 'test', {
    path: ['AI_PROVIDER'],
    message: 'The mock AI provider is only allowed when NODE_ENV is test',
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration\n${problems.join('\n')}`);
}
