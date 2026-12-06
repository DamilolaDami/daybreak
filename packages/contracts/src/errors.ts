import { z } from 'zod';

export const ErrorCodeSchema = z.enum([
  'INVALID_INPUT',
  'FORBIDDEN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'AUTH_EXPIRED',
  'STORE_REJECTED',
  'PROVIDER_ERROR',
  'BUDGET_EXCEEDED',
  'UNAVAILABLE',
  /** A fix branch's tests ran and failed (or timed out). */
  'TESTS_FAILED',
  /** A command the agent ran exited non-zero, timed out or was stopped (ADR 0022). */
  'COMMAND_FAILED',
  'UNKNOWN',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const AppErrorSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  retryable: z.boolean().optional(),
  details: z.unknown().optional(),
});
export type AppError = z.infer<typeof AppErrorSchema>;

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };
