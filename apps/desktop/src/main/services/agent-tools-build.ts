import { z } from 'zod';
import { buildUploadPlan, defineTool } from '@daybreak/agent';
import { BuildStoreSchema, contract, type App, type Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { git } from '../../shared/git';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import type { AgentInteractions } from './agent-interactions';
import { headCommit } from './repo-read';

export interface BuildToolDeps {
  listApps(): Promise<App[]>;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
  worker(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
}

/**
 * Build and upload to testers (ADR 0023). The agent can only propose it;
 * the user sets how each app builds, and approves every upload.
 */
export function buildBuildTools(deps: BuildToolDeps) {
  return [
    defineTool({
      name: 'propose_build_upload',
      title: 'Drafting a build upload',
      description:
        'Draft a plan to build the app’s latest commit and upload it for testers: App Store → TestFlight, Google Play → internal testing track. Uses the build command the user set in Settings → Apps → Commands → Build and upload; if none is set, tell them to add one there (you can’t). Daybreak builds a clean copy of the current commit and uploads with the store key it holds. It never releases to customers. notes become Google Play release notes; for TestFlight, set What to Test later with propose_build_actions once the build is processed.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        store: BuildStoreSchema,
        notes: z.string().trim().max(500).optional(),
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId, store, notes, goal }) => {
        const app = (await deps.listApps()).find((a) => a.id === appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        if (!app.repoPath)
          throw appError('INVALID_INPUT', `${app.name} has no linked code folder.`);
        if (store === 'app_store' && !app.ascCredentialId)
          throw appError('INVALID_INPUT', `${app.name} isn’t connected to App Store Connect.`);
        if (store === 'google_play' && (!app.playCredentialId || !app.packageName))
          throw appError('INVALID_INPUT', `${app.name} isn’t connected to Google Play.`);
        const { builds } = contract['apps.releaseBuilds'].output.parse(
          await deps.worker('apps.releaseBuilds', { appId }),
        );
        const build = builds[store];
        if (!build)
          throw appError(
            'INVALID_INPUT',
            `No ${store === 'app_store' ? 'App Store' : 'Google Play'} build is set up for ${app.name}. The user adds one in Settings → Apps → Commands → Build and upload.`,
          );
        const head = await headCommit(app.repoPath);
        const subject = (await git(app.repoPath, ['log', '-1', '--format=%s', head.sha])).trim();
        const plan = await deps.createPlan(
          buildUploadPlan({
            appId,
            appName: app.name,
            store,
            build,
            commit: { ...head, subject },
            ...(notes ? { notes } : {}),
            ...(goal ? { goal } : {}),
          }),
        );
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `Build ${head.sha.slice(0, 7)} and upload for testers`,
        );
      },
    }),
  ];
}
