import { z } from 'zod';
import { ErrorCodeSchema } from './errors';

export const SyncSourceSchema = z.enum([
  'reviews',
  'sales',
  'crashes',
  'analytics',
  'keywords',
  'store',
]);
export type SyncSource = z.infer<typeof SyncSourceSchema>;
export const SyncHealthSchema = z.object({
  attemptedAt: z.number().int().nonnegative(),
  lastSuccessAt: z.number().int().nonnegative().nullable(),
  errorCode: ErrorCodeSchema.nullable(),
});
export const ActivityJobSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  scope: z.string().nullable(),
  status: z.enum(['queued', 'running', 'done', 'dead']),
  createdAt: z.number().nullable(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  runAt: z.number(),
  attempts: z.number().int(),
  maxAttempts: z.number().int(),
  errorCode: ErrorCodeSchema.nullable(),
  hasError: z.boolean(),
  canRetry: z.boolean(),
});
export const ConnectionHealthSchema = z.object({
  id: z.string(),
  source: SyncSourceSchema,
  scopeId: z.string(),
  label: z.string(),
  detail: z.string(),
  appId: z.string().nullable(),
  status: z.enum(['ok', 'error', 'unchecked', 'setup']),
  attemptedAt: z.number().nullable(),
  lastSuccessAt: z.number().nullable(),
  errorCode: ErrorCodeSchema.nullable(),
  canCheck: z.boolean(),
});
export const ActivityDataSchema = z.object({
  at: z.number(),
  jobs: z.array(ActivityJobSchema).max(50),
  counts: z.object({
    queued: z.number().int(),
    running: z.number().int(),
    failed: z.number().int(),
  }),
  connections: z.array(ConnectionHealthSchema),
});
export type ActivityData = z.infer<typeof ActivityDataSchema>;
export const ActivitySnapshotSchema = z.object({
  worker: z.enum(['ready', 'unavailable', 'unresponsive']),
  checkedAt: z.number(),
  data: ActivityDataSchema.nullable(),
});
export type ActivitySnapshot = z.infer<typeof ActivitySnapshotSchema>;
export const ActivityCheckSchema = z.object({
  source: SyncSourceSchema.exclude(['store']),
  scopeId: z.string().min(1).max(128),
});

/** A fixed vocabulary keeps stored errors, payloads and secrets out of IPC. */
export function activityErrorMessage(code: z.infer<typeof ErrorCodeSchema> | null) {
  switch (code) {
    case 'AUTH_EXPIRED':
      return 'Credentials were rejected. Reconnect this service in Store keys.';
    case 'FORBIDDEN':
      return 'Access was denied. Check the credential’s app and report permissions.';
    case 'RATE_LIMITED':
      return 'The service is rate limiting requests. Wait before trying again.';
    case 'INVALID_INPUT':
      return 'Setup is incomplete. Check the app and service settings.';
    case 'NOT_FOUND':
      return 'A required app, project or report could not be found.';
    case 'BUDGET_EXCEEDED':
      return 'The model budget is reached. Review Budget settings.';
    case 'UNAVAILABLE':
      return 'The service could not be reached. Check connectivity and try again.';
    case 'STORE_REJECTED':
      return 'The store rejected this request. Review the app’s setup and permissions.';
    default:
      return 'This check did not complete. Review connection settings and try again.';
  }
}
