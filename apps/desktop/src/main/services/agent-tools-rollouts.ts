import { z } from 'zod';
import { buildRolloutPlan, defineTool } from '@daybreak/agent';
import {
  RolloutChangeSchema,
  RolloutsSchema,
  type App,
  type Plan,
  type Rollouts,
} from '@daybreak/contracts';
import { appError, toAppError } from '@daybreak/core';
import { readPhasedRelease } from '@daybreak/connector-app-store-connect';
import { createPlayVitalsReader, readPlayTrack } from '@daybreak/connector-google-play';
import type { AgentInteractions } from './agent-interactions';
import { ascClientFor, playAccountFor, playClientFor, type CredentialDb } from './credentials';

export interface RolloutToolDeps {
  listApps(): Promise<App[]>;
  credentialDb: CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
}

const appId = z.string().describe('Daybreak app id from list_apps');

async function appOf(deps: RolloutToolDeps, id: string) {
  const app = (await deps.listApps()).find((a) => a.id === id);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  return app;
}

/** Live rollout state in both stores; a store that isn't connected reads as null. */
export async function rolloutsFor(
  deps: Pick<RolloutToolDeps, 'credentialDb'>,
  app: App,
  priority: 'user' | 'background' = 'user',
): Promise<Rollouts> {
  const [appStore, googlePlay] = await Promise.all([
    app.ascCredentialId && app.ascAppId
      ? readPhasedRelease(
          await ascClientFor(deps.credentialDb, app.ascCredentialId, { priority }),
          app.ascAppId,
        )
      : Promise.resolve(null),
    app.playCredentialId && app.packageName
      ? readPlayTrack(await playClientFor(deps.credentialDb, app.playCredentialId), app.packageName)
      : Promise.resolve(null),
  ]);
  return RolloutsSchema.parse({ appStore, googlePlay });
}

/**
 * Rollouts and Android vitals. Reads are live; a change to a rollout is only
 * ever a plan the user approves (widening one needs a second confirmation).
 */
export function buildRolloutTools(deps: RolloutToolDeps) {
  return [
    defineTool({
      name: 'get_rollouts',
      title: 'Reading your rollouts',
      description:
        'Where the newest release stands in each store: the App Store phased release (state, day of 7, approximate % of automatic updates) and Google Play production track releases (version codes, status, staged share). null for a store that isn’t connected. Read-only.',
      readOnly: true,
      input: z.object({ appId }),
      run: async ({ appId: id }) => rolloutsFor(deps, await appOf(deps, id)),
    }),
    defineTool({
      name: 'get_play_vitals',
      title: 'Reading Android vitals',
      description:
        'Daily user-perceived crash rate and ANR rate on Google Play by version code (share of daily users, 0–1), up to the newest complete day (usually 1–2 days ago). Use it with get_rollouts to judge whether a new version is worse. Read-only.',
      readOnly: true,
      input: z.object({ appId, days: z.number().int().min(1).max(28).default(14) }),
      run: async ({ appId: id, days }) => {
        const app = await appOf(deps, id);
        if (!app.playCredentialId || !app.packageName)
          throw appError('INVALID_INPUT', `${app.name} isn’t connected to Google Play.`);
        const reader = createPlayVitalsReader(
          await playAccountFor(deps.credentialDb, app.playCredentialId),
        );
        // ANR data is separate; a failure there shouldn't hide crash rates.
        const [crashes, anrs] = await Promise.all([
          reader.crashRate(app.packageName, days),
          reader.anrRate(app.packageName, days).catch((err: unknown) => toAppError(err)),
        ]);
        return {
          crashRate: crashes,
          anrRate: Array.isArray(anrs) ? anrs : { error: anrs.message },
        };
      },
    }),
    defineTool({
      name: 'propose_rollout_change',
      title: 'Drafting a rollout change',
      description:
        'Draft a plan to change a staged rollout. App Store: pause, resume or complete the phased release. Google Play: halt, resume, set_fraction (staged share) or complete the production release. Halting or pausing is the safe move when a release is crashing; completing or widening a rollout needs the user to confirm twice. Daybreak re-reads the live state and shows the user a plan; nothing changes until they approve.',
      readOnly: false,
      input: z.object({
        appId,
        changes: z.array(RolloutChangeSchema).min(1).max(2),
        goal: z.string().max(200).optional().describe('One line on why, e.g. the crash spike'),
      }),
      run: async ({ appId: id, changes, goal }) => {
        const app = await appOf(deps, id);
        const state = await rolloutsFor(deps, app);
        const plan = await deps.createPlan(
          buildRolloutPlan({
            appId: id,
            appName: app.name,
            state,
            changes,
            ...(goal ? { goal } : {}),
          }),
        );
        const todo = plan.steps.filter((s) => s.change !== 'unchanged').length;
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          todo ? `${todo} rollout change${todo === 1 ? '' : 's'} to review` : 'Nothing to change',
        );
      },
    }),
  ];
}
