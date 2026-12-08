import { z } from 'zod';
import { AsoMarketsSchema, type App, type AsoMarkets } from '@daybreak/contracts';
import { marketsFrom, toAppError } from '@daybreak/core';
import { readLocalizations } from '@daybreak/connector-app-store-connect';
import { ascClientFor } from './credentials';
import type { StoreSetupDeps } from './store-setup';

const TotalsSchema = z.object({
  days: z.number().int(),
  territories: z.array(
    z.object({
      territory: z.string(),
      impressions: z.number(),
      pageViews: z.number(),
      gets: z.number(),
    }),
  ),
});

/**
 * Traffic by country from the worker, and the listing's languages read live
 * from App Store Connect. If the languages can't be read, the countries still
 * show, with a note, and nothing is flagged.
 */
export async function asoMarkets(
  deps: StoreSetupDeps & { worker(channel: 'aso.territories', input: unknown): Promise<unknown> },
  appId: string,
): Promise<AsoMarkets> {
  const app: App | undefined = (await deps.listApps()).find((a) => a.id === appId);
  if (!app) throw new Error('App not found');
  const totals = TotalsSchema.parse(await deps.worker('aso.territories', { appId, days: 30 }));
  const notes: string[] = [];
  let locales: string[] | null = null;
  if (app.ascCredentialId && app.ascAppId) {
    try {
      const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
      const l = await readLocalizations(http, app.ascAppId);
      locales = [
        ...new Set([
          ...(l.info?.locales ?? []).map((x) => x.locale),
          ...(l.version?.locales ?? []).map((x) => x.locale),
        ]),
      ];
    } catch (err) {
      notes.push(`Couldn’t read your listing’s languages: ${toAppError(err).message}`);
    }
  }
  return AsoMarketsSchema.parse(
    marketsFrom({
      days: totals.days,
      territories: totals.territories,
      locales: locales?.length ? locales : null,
      notes,
    }),
  );
}
