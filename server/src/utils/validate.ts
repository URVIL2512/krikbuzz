import type { z } from 'zod';
import { HttpError } from './httpError.js';

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
  throw new HttpError(400, 'invalid_input', fields[0]?.message ?? 'Invalid input', { fields });
}
