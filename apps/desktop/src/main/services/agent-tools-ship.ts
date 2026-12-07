import { z } from 'zod';
import { buildShipPlan, defineTool } from '@daybreak/agent';
import { BuildStoreSchema, contract, type App, type Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { readReleaseState } from '@daybreak/connector-app-store-connect';
import { git } from '../../shared/git';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import type { AgentInteractions } from './agent-interactions';
import { ascClientFor, type CredentialDb } from './credentials';
import { headCommit } from './repo-read';
import { fullReadiness } from './store-setup';

export interface ShipToolDeps {
  listApps(): Promise<App[]>;
  credentialDb: CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
  worker(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
}

const LOCALE = 'en-US';

/**
 * Ship a release as one plan (ADR 0026). The agent only proposes it; the
 * user approves the plan, then confirms submitting or releasing to production
 * a second time.
 */
export function buildShipTools(deps: ShipToolDeps) {
  return [
    defineTool({
      name: 'propose_ship_release',
      title: 'Drafting a release',
      description:
        'Draft one plan that ships the app’s latest commit to customers. App Store: create the version if needed, build and upload, wait for Apple to process the build and attach it, set What’s New, then submit for review. Google Play: build and upload to internal testing, then release it to rolloutPercent% of production users. Uses the build command from Settings → Apps → Commands → Build and upload; if none is set, tell the user to add one there. For the App Store, versionString must match the version the build produces (read pubspec.yaml or MARKETING_VERSION first) and ask the user whether the app uses non-exempt encryption if you don’t know. Set submit to false to stop before review.',
      readOnly: false,
      input: z.object({
        appId: z.string().describe('Daybreak app id from list_apps'),
        store: BuildStoreSchema,
        versionString: z
          .string()
          .regex(/^\d+(\.\d+){0,2}$/)
          .optional()
          .describe('App Store only: the marketing version, like 1.4.0'),
        whatsNew: z.string().trim().min(1).max(4000).optional().describe('App Store only'),
        usesNonExemptEncryption: z.boolean().optional().describe('App Store only'),
        submit: z.boolean().default(true).describe('App Store only: submit for review at the end'),
        rolloutPercent: z.number().int().min(1).max(100).default(10).describe('Google Play only'),
        notes: z.string().trim().max(500).optional().describe('Google Play release notes'),
        goal: z.string().max(200).optional(),
      }),
      run: async (input) => {
        const app = (await deps.listApps()).find((a) => a.id === input.appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        if (!app.repoPath)
          throw appError('INVALID_INPUT', `${app.name} has no linked code folder.`);
        if (input.store === 'app_store' && (!app.ascCredentialId || !app.ascAppId))
          throw appError('INVALID_INPUT', `${app.name} isn’t connected to App Store Connect.`);
        if (input.store === 'google_play' && (!app.playCredentialId || !app.packageName))
          throw appError('INVALID_INPUT', `${app.name} isn’t connected to Google Play.`);
        const { builds } = contract['apps.releaseBuilds'].output.parse(
          await deps.worker('apps.releaseBuilds', { appId: app.id }),
        );
        const build = builds[input.store];
        if (!build)
          throw appError(
            'INVALID_INPUT',
            `No ${input.store === 'app_store' ? 'App Store' : 'Google Play'} build is set up for ${app.name}. The user adds one in Settings → Apps → Commands → Build and upload.`,
          );
        const head = await headCommit(app.repoPath);
        const subject = (await git(app.repoPath, ['log', '-1', '--format=%s', head.sha])).trim();
        const commit = { ...head, subject };
        const base = {
          appId: app.id,
          appName: app.name,
          build,
          commit,
          ...(input.goal ? { goal: input.goal } : {}),
        };

        let plan: Plan;
        let summary: string;
        if (input.store === 'app_store' && app.ascCredentialId && app.ascAppId) {
          if (!input.versionString)
            throw appError('INVALID_INPUT', 'Give the version string the build produces.');
          if (input.usesNonExemptEncryption === undefined)
            throw appError(
              'INVALID_INPUT',
              'Ask the user whether the app uses non-exempt encryption, then pass usesNonExemptEncryption.',
            );
          const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
          const [state, readiness] = await Promise.all([
            readReleaseState(http, app.ascAppId, input.versionString, LOCALE),
            input.submit
              ? fullReadiness(http, { ...app, ascAppId: app.ascAppId }, LOCALE)
              : Promise.resolve(null),
          ]);
          plan = buildShipPlan({
            ...base,
            store: 'app_store',
            appStore: {
              versionString: input.versionString,
              locale: LOCALE,
              usesNonExemptEncryption: input.usesNonExemptEncryption,
              submit: input.submit,
              state,
              readiness:
                readiness?.version?.versionString === input.versionString ? readiness : null,
              ...(input.whatsNew ? { whatsNew: input.whatsNew } : {}),
            },
          });
          summary = `Ship ${input.versionString} (${head.sha.slice(0, 7)})${input.submit ? ' and submit for review' : ''}`;
        } else {
          plan = buildShipPlan({
            ...base,
            store: 'google_play',
            googlePlay: {
              rolloutPercent: input.rolloutPercent,
              ...(input.notes ? { notes: input.notes } : {}),
            },
          });
          summary = `Ship ${head.sha.slice(0, 7)} to ${input.rolloutPercent}% of Google Play users`;
        }
        return deps.interactions.reviewPlan(await deps.createPlan(plan), app.name, summary);
      },
    }),
  ];
}
