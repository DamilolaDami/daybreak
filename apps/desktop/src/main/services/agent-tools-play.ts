import { z } from 'zod';
import { buildPlayListingPlan, defineTool } from '@daybreak/agent';
import { PlayListingChangesSchema, type App, type Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { readPlayListings } from '@daybreak/connector-google-play';
import type { AgentInteractions } from './agent-interactions';
import { playClientFor, type CredentialDb } from './credentials';

const appId = z.string().describe('Daybreak app id from list_apps');

/** Google Play store listing: read it, or propose edits as a plan. */
export function buildPlayTools(deps: {
  listApps(): Promise<App[]>;
  credentialDb: CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
}) {
  const playOf = async (id: string) => {
    const app = (await deps.listApps()).find((a) => a.id === id);
    if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
    if (!app.playCredentialId || !app.packageName)
      throw appError('INVALID_INPUT', `${app.name} isn’t connected to Google Play.`);
    const client = await playClientFor(deps.credentialDb, app.playCredentialId);
    return { app, listings: () => readPlayListings(client, app.packageName ?? '') };
  };
  return [
    defineTool({
      name: 'get_play_listing',
      title: 'Reading your Google Play listing',
      description:
        'The app’s Google Play store listing in every language it has: app name (max 30), short description (max 80) and full description (max 4000). Read-only.',
      readOnly: true,
      input: z.object({ appId }),
      run: async ({ appId: id }) => ({ listings: await (await playOf(id)).listings() }),
    }),
    defineTool({
      name: 'propose_play_listing_changes',
      title: 'Drafting Google Play listing changes',
      description:
        'Draft a plan to change one language’s Google Play listing: app name (30), short description (80) and/or full description (4000). Only languages that already exist. Daybreak diffs it against the live listing and shows the user a plan; nothing changes until they approve, and each field is written only if it still matches what they saw.',
      readOnly: false,
      input: z.object({
        appId,
        changes: PlayListingChangesSchema,
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId: id, changes, goal }) => {
        const { app, listings } = await playOf(id);
        const plan = await deps.createPlan(
          buildPlayListingPlan({
            appId: id,
            appName: app.name,
            listings: await listings(),
            changes,
            ...(goal ? { goal } : {}),
          }),
        );
        const n = plan.steps.filter((s) => s.change !== 'unchanged').length;
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${n} Google Play listing change${n === 1 ? '' : 's'} to review`,
        );
      },
    }),
  ];
}
