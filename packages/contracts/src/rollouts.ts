import { z } from 'zod';

/** Where a release's rollout stands in each store, as the agent and plans see it. */
export const PhasedReleaseSchema = z.object({
  phasedReleaseId: z.string(),
  versionString: z.string(),
  appStoreState: z.string(),
  state: z.enum(['INACTIVE', 'ACTIVE', 'PAUSED', 'COMPLETE']),
  currentDayNumber: z.number().int().nullable(),
  percent: z.number(),
  startDate: z.string().nullable(),
});
export type PhasedReleaseState = z.infer<typeof PhasedReleaseSchema>;

export const PlayTrackReleaseSchema = z.object({
  name: z.string().nullable(),
  versionCodes: z.array(z.string()),
  status: z.enum(['draft', 'inProgress', 'halted', 'completed']),
  userFraction: z.number().nullable(),
});
export type PlayTrackReleaseState = z.infer<typeof PlayTrackReleaseSchema>;

export const RolloutsSchema = z.object({
  /** null: not connected, or no phased release on a released version. */
  appStore: PhasedReleaseSchema.nullable(),
  /** Production track releases; null when not connected to Google Play. */
  googlePlay: z.array(PlayTrackReleaseSchema).nullable(),
});
export type Rollouts = z.infer<typeof RolloutsSchema>;

/** A change the agent proposes; the plan diffs it against the live rollout. */
export const RolloutChangeSchema = z.discriminatedUnion('store', [
  z.object({
    store: z.literal('app_store'),
    action: z
      .enum(['pause', 'resume', 'complete'])
      .describe('pause stops automatic updates; complete releases to everyone now'),
  }),
  z.object({
    store: z.literal('google_play'),
    action: z
      .enum(['halt', 'resume', 'set_fraction', 'complete'])
      .describe('halt stops the staged rollout; complete releases to 100%'),
    userFraction: z
      .number()
      .gt(0)
      .lt(1)
      .optional()
      .describe('For set_fraction: share of users, e.g. 0.2 for 20%'),
    versionCodes: z
      .array(z.string().regex(/^\d+$/))
      .min(1)
      .optional()
      .describe('Which release; defaults to the one being rolled out or halted'),
  }),
]);
export type RolloutChange = z.infer<typeof RolloutChangeSchema>;
