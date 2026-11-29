import {
  AsoInsightsSchema,
  KeywordIdeaSchema,
  type App,
  type AsoInsights,
} from '@daybreak/contracts';
import { auditListing, starterTerms, toAppError } from '@daybreak/core';
import { readExperiments } from '@daybreak/connector-app-store-connect';
import { z } from 'zod';
import { ascClientFor } from './credentials';
import { listingFor, type StoreSetupDeps } from './store-setup';

/**
 * Listing audit, keyword ideas and A/B tests for one app. The listing and
 * tests are read live from App Store Connect; ideas come from the worker,
 * which has the ranks and reviews. A part that can't be read becomes a note,
 * never a failure of the whole view.
 */
export async function asoInsights(
  deps: StoreSetupDeps & { worker(channel: 'aso.ideas', input: unknown): Promise<unknown> },
  appId: string,
): Promise<AsoInsights> {
  const app: App | undefined = (await deps.listApps()).find((a) => a.id === appId);
  if (!app) throw new Error('App not found');
  const notes: string[] = [];
  let audit: AsoInsights['audit'] = null;
  let experiments: AsoInsights['experiments'] = [];
  let listingText = '';
  let starter: { term: string; why: string }[] = [];

  if (app.ascCredentialId && app.ascAppId) {
    try {
      const l = await listingFor(deps, appId);
      // Audit what you can change next: the version being prepared if there is one.
      const next = l.next && l.nextInfo?.editable;
      const v = next ? l.next : l.live;
      const name = (next ? l.nextInfo?.name : null) ?? l.name;
      const subtitle = (next ? l.nextInfo?.subtitle : null) ?? l.subtitle;
      audit = auditListing({
        name,
        subtitle,
        keywords: v?.keywords ?? null,
        promotionalText: v?.promotionalText ?? null,
        screenshots: l.screenshots.map((s) => ({ label: s.label, count: s.urls.length })),
        version: v ? (next ? 'next' : 'live') : null,
        editable: Boolean(next && l.next?.editable),
      });
      listingText = [name, subtitle, v?.keywords].filter(Boolean).join(' ');
      starter = starterTerms({ name, subtitle, keywords: v?.keywords ?? null });
    } catch (err) {
      notes.push(`Couldn’t read the listing: ${toAppError(err).message}`);
    }
    try {
      const http = await ascClientFor(deps.credentialDb, app.ascCredentialId);
      experiments = await readExperiments(http, app.ascAppId);
    } catch (err) {
      notes.push(`Couldn’t read A/B tests: ${toAppError(err).message}`);
    }
  } else notes.push('Connect App Store Connect to audit the listing and see A/B tests.');

  const ideas = z
    .array(KeywordIdeaSchema)
    .parse(await deps.worker('aso.ideas', { appId, listingText, starter }));
  return AsoInsightsSchema.parse({ audit, ideas, experiments, notes });
}
