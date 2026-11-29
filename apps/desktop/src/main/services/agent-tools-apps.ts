import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import type { AppProposal } from '@daybreak/contracts';
import { defineTool } from '@daybreak/agent';
import { appError } from '@daybreak/core';
import * as creds from './credentials';
import type { AgentToolDeps } from './agent-tools';

const HOW_TO: Record<'app_store' | 'google_play', string[]> = {
  app_store: [
    'App Store Connect → Users and Access → Integrations → App Store Connect API.',
    'Team Keys → + → name it "Daybreak", role App Manager. Download the .p8 (only once).',
    'Note the Issuer ID (above the table) and the Key ID.',
    'In Daybreak: Add app → App Store, enter both IDs and choose the .p8 file. Daybreak verifies the key and lists your apps.',
  ],
  google_play: [
    'Google Cloud Console: enable the Google Play Android Developer API in a project.',
    'IAM & Admin → Service accounts → create "Daybreak" → Keys → Add key → JSON.',
    'Play Console → Users and permissions → invite the service-account email with access to the app.',
    'In Daybreak: Add app → Google Play, choose the .json file and enter the package name. Daybreak verifies access.',
  ],
};

export function buildAppTools(deps: AgentToolDeps) {
  return [
    defineTool({
      name: 'list_apps',
      title: 'Listing your apps',
      description:
        'List the apps already added to Daybreak, with which stores each is connected to.',
      readOnly: true,
      input: z.object({}),
      run: async () =>
        (await deps.listApps()).map((a) => ({
          id: a.id,
          name: a.name,
          appStore: a.ascAppId ? { bundleId: a.bundleId, ascAppId: a.ascAppId } : null,
          googlePlay: a.packageName ? { packageName: a.packageName } : null,
          repoPath: a.repoPath,
        })),
    }),
    defineTool({
      name: 'list_store_keys',
      title: 'Checking saved store keys',
      description:
        'List saved App Store Connect API keys and Google Play service accounts (labels and ids only; secrets are never exposed). Use an id with the other tools.',
      readOnly: true,
      input: z.object({}),
      run: async () =>
        (await deps.listCredentials())
          .filter((c) => c.kind === 'asc' || c.kind === 'play')
          .map((c) => ({
            id: c.id,
            store: c.kind === 'asc' ? 'app_store' : 'google_play',
            label: c.label,
            detail: c.detail,
          })),
    }),
    defineTool({
      name: 'list_app_store_apps',
      title: 'Looking up your App Store apps',
      description:
        'List the apps an App Store Connect key can see (name, bundle id, App Store app id). Calls Apple.',
      readOnly: true,
      input: z.object({
        credentialId: z.string().describe('An App Store key id from list_store_keys'),
      }),
      run: async ({ credentialId }) => (await creds.ascApps(deps.credentialDb, credentialId)).apps,
    }),
    defineTool({
      name: 'check_google_play_access',
      title: 'Checking Google Play access',
      description:
        'Check that a saved Google Play service account can read a package. Calls Google; read-only.',
      readOnly: true,
      input: z.object({
        credentialId: z.string().describe('A Google Play key id from list_store_keys'),
        packageName: z.string().describe('Android package name, e.g. com.example.app'),
      }),
      run: async (input) => {
        await creds.checkPlay(deps.credentialDb, input);
        return { ok: true, packageName: input.packageName };
      },
    }),
    defineTool({
      name: 'how_to_connect_store',
      title: 'Getting setup steps',
      description:
        'Step-by-step instructions for creating the store credentials Daybreak needs. Use when the user has no saved key yet.',
      readOnly: true,
      input: z.object({ store: z.enum(['app_store', 'google_play']) }),
      run: async ({ store }) => ({ store, steps: HOW_TO[store] }),
    }),
    defineTool({
      name: 'propose_new_app',
      title: 'Preparing an app for you to confirm',
      description:
        'Propose adding an app to Daybreak. This only shows the user a card with a "Review & add" button that opens the add-app wizard prefilled; nothing is created until they confirm. Use ids from the other tools. Omit a store the app is not on. If the user has no saved key for a store, still propose: the wizard lets them add one.',
      readOnly: false,
      input: z.object({
        name: z.string().min(1).max(100),
        appStore: z
          .object({
            credentialId: z.string().describe('App Store key id from list_store_keys'),
            ascAppId: z.string().optional().describe('App id from list_app_store_apps'),
          })
          .optional(),
        googlePlay: z
          .object({
            packageName: z.string(),
            credentialId: z
              .string()
              .optional()
              .describe('Google Play key id from list_store_keys, if saved'),
          })
          .optional(),
        repoPath: z
          .string()
          .optional()
          .describe('Absolute path to the app’s code folder, if the user gave one'),
        note: z
          .string()
          .max(300)
          .optional()
          .describe('One line for the user about anything still needed'),
      }),
      run: async (input) => {
        const proposal = await buildProposal(deps, input);
        deps.broadcast({ type: 'agent.proposal', proposal });
        return {
          status: 'shown_to_user',
          message:
            'A card is now in the chat. The user reviews and confirms it in the add-app wizard. Do not claim the app was added.',
        };
      },
    }),
  ];
}

async function buildProposal(
  deps: AgentToolDeps,
  input: {
    name: string;
    appStore?: { credentialId: string; ascAppId?: string | undefined } | undefined;
    googlePlay?: { packageName: string; credentialId?: string | undefined } | undefined;
    repoPath?: string | undefined;
    note?: string | undefined;
  },
): Promise<AppProposal> {
  const list = await deps.listCredentials();
  const find = (id: string, kind: 'asc' | 'play') => {
    const c = list.find((x) => x.id === id && x.kind === kind);
    if (!c)
      throw appError(
        'NOT_FOUND',
        `No saved ${kind === 'asc' ? 'App Store' : 'Google Play'} key with id ${id}. Call list_store_keys.`,
      );
    return c;
  };

  let appStore: AppProposal['appStore'] = null;
  if (input.appStore) {
    const key = find(input.appStore.credentialId, 'asc');
    let app = null;
    if (input.appStore.ascAppId) {
      const { apps } = await creds.ascApps(deps.credentialDb, key.id);
      app = apps.find((a) => a.id === input.appStore?.ascAppId) ?? null;
      if (!app)
        throw appError(
          'NOT_FOUND',
          'That App Store app id is not visible to this key. Call list_app_store_apps.',
        );
    }
    appStore = {
      credentialId: key.id,
      credentialLabel: key.label,
      ascAppId: app?.id ?? null,
      ascAppName: app?.name ?? null,
      bundleId: app?.bundleId ?? null,
    };
  }

  let googlePlay: AppProposal['googlePlay'] = null;
  if (input.googlePlay) {
    const key = input.googlePlay.credentialId ? find(input.googlePlay.credentialId, 'play') : null;
    googlePlay = {
      credentialId: key?.id ?? null,
      credentialLabel: key?.label ?? null,
      packageName: input.googlePlay.packageName.trim(),
    };
  }

  let repoPath: string | null = null;
  if (input.repoPath) {
    if (!isAbsolute(input.repoPath))
      throw appError('INVALID_INPUT', 'repoPath must be an absolute path.');
    const s = await stat(input.repoPath).catch(() => null);
    if (!s?.isDirectory()) throw appError('NOT_FOUND', `No folder at ${input.repoPath}.`);
    repoPath = input.repoPath;
  }

  return {
    id: randomUUID(),
    name: input.name,
    appStore,
    googlePlay,
    repoPath,
    note: input.note ?? null,
  };
}
