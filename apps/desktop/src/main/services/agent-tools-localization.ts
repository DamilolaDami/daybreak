import { z } from 'zod';
import { buildLocalizationPlan, defineTool } from '@daybreak/agent';
import {
  APP_STORE_LOCALES,
  AppLocalizationsSchema,
  LocaleTextSchema,
  type App,
  type Plan,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { readLocalizations } from '@daybreak/connector-app-store-connect';
import type { AgentInteractions } from './agent-interactions';
import { ascClientFor, type CredentialDb } from './credentials';

export interface LocalizationToolDeps {
  listApps(): Promise<App[]>;
  credentialDb: CredentialDb;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
}

const appId = z.string().describe('Daybreak app id from list_apps');

async function read(deps: LocalizationToolDeps, id: string) {
  const app = (await deps.listApps()).find((a) => a.id === id);
  if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
  if (!app.ascCredentialId || !app.ascAppId)
    throw appError('INVALID_INPUT', `${app.name} isn’t connected to App Store Connect.`);
  const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
  return { app, state: AppLocalizationsSchema.parse(await readLocalizations(http, app.ascAppId)) };
}

/** Translations of App Store text: read every locale, propose all of them as one plan. */
export function buildLocalizationTools(deps: LocalizationToolDeps) {
  return [
    defineTool({
      name: 'get_localizations',
      title: 'Reading your App Store languages',
      description: `Every locale of the App Store version being prepared (description, keywords, promotional text, What’s New), the app name and subtitle, and each subscription’s display name and description. Use it before propose_localizations. version or info is null when nothing is being prepared. Locales App Store Connect accepts: ${APP_STORE_LOCALES.join(', ')}. Read-only.`,
      readOnly: true,
      input: z.object({ appId }),
      run: async ({ appId: id }) => (await read(deps, id)).state,
    }),
    defineTool({
      name: 'propose_localizations',
      title: 'Drafting translations',
      description:
        'Draft translated App Store text for one or more locales as one plan: listing text and What’s New (version), app name and subtitle (info), and subscription names and descriptions (by product id). Translate from the primary locale; write naturally for each market rather than word for word, keep the app’s name unless it is localized already, and fit Apple’s limits (name and subtitle 30, keywords 100 comma-separated, subscription name 30 and description 45). Fields that already match are skipped. Nothing changes until the user approves; each step re-checks App Store Connect first.',
      readOnly: false,
      input: z.object({
        appId,
        locales: z.array(LocaleTextSchema).min(1).max(40),
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId: id, locales, goal }) => {
        const { app, state } = await read(deps, id);
        const plan = await deps.createPlan(
          buildLocalizationPlan({
            appId: id,
            appName: app.name,
            state,
            locales,
            ...(goal ? { goal } : {}),
          }),
        );
        const n = plan.steps.filter((s) => s.change !== 'unchanged').length;
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${n} translation${n === 1 ? '' : 's'} in ${locales.length} language${locales.length === 1 ? '' : 's'} to review`,
        );
      },
    }),
  ];
}
