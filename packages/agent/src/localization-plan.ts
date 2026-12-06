import { z } from 'zod';
import type { AppLocalizations, LocaleText, Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const LOCALIZATION_STEP = {
  version: 'asc.localization.version',
  info: 'asc.localization.info',
  subscription: 'asc.localization.subscription',
} as const;

const before = z.string().nullable().optional();
export const VersionLocaleStepSchema = z.object({
  versionId: z.string().min(1),
  locale: z.string().min(2),
  after: z.partialRecord(
    z.enum(['description', 'keywords', 'promotionalText', 'whatsNew']),
    z.string(),
  ),
  before: z.partialRecord(
    z.enum(['description', 'keywords', 'promotionalText', 'whatsNew']),
    before,
  ),
});
export const InfoLocaleStepSchema = z.object({
  appInfoId: z.string().min(1),
  locale: z.string().min(2),
  after: z.partialRecord(z.enum(['name', 'subtitle']), z.string()),
  before: z.partialRecord(z.enum(['name', 'subtitle']), before),
});
export const SubscriptionLocaleStepSchema = z.object({
  subscriptionId: z.string().min(1),
  locale: z.string().min(2),
  after: z.object({ name: z.string().min(1), description: z.string().optional() }),
  before: z.object({ name: before, description: before }),
});

const LABEL: Record<string, string> = {
  name: 'name',
  subtitle: 'subtitle',
  description: 'description',
  keywords: 'keywords',
  promotionalText: 'promotional text',
  whatsNew: 'What’s New',
};

/** The fields that differ from what App Store Connect has now, with their current values. */
function diff<K extends string>(
  now: Partial<Record<K, string | null>> | undefined,
  next: Partial<Record<K, string>>,
) {
  const after: Partial<Record<K, string>> = {};
  const was: Partial<Record<K, string | null>> = {};
  for (const [k, v] of Object.entries(next) as [K, string | undefined][]) {
    if (v === undefined || (now?.[k] ?? '') === v) continue;
    after[k] = v;
    was[k] = now?.[k] ?? null;
  }
  return { after, was, fields: Object.keys(after) as K[] };
}

const list = (fields: string[]) => fields.map((f) => LABEL[f] ?? f).join(', ');

/**
 * Translated listing, What's New, app name and subscription text, one plan
 * for every locale. Each step re-checks the store before writing so a
 * translation never replaces an edit made after the plan was drafted.
 */
export function buildLocalizationPlan(input: {
  appId: string;
  appName: string;
  state: AppLocalizations;
  locales: LocaleText[];
  goal?: string;
}): Plan {
  const { state } = input;
  const seen = new Set<string>();
  for (const l of input.locales) {
    if (seen.has(l.locale)) throw appError('INVALID_INPUT', `${l.locale} is listed twice.`);
    seen.add(l.locale);
  }
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'localization',
    title: `Translate ${input.appName} into ${input.locales.length} language${input.locales.length === 1 ? '' : 's'}`,
    goal: input.goal ?? 'Localize the App Store listing and subscriptions',
  });
  let changes = 0;
  for (const l of input.locales) {
    if (l.version && Object.keys(l.version).length) {
      if (!state.version)
        throw appError(
          'INVALID_INPUT',
          'Listing text and What’s New can only be translated on a version being prepared. Create the next version in App Store Connect first.',
        );
      const now = state.version.locales.find((x) => x.locale === l.locale);
      const d = diff(now, l.version);
      if (d.fields.length) {
        plan.add({
          kind: LOCALIZATION_STEP.version,
          input: VersionLocaleStepSchema.parse({
            versionId: state.version.id,
            locale: l.locale,
            after: d.after,
            before: d.was,
          }),
          change: now ? 'update' : 'create',
          group: l.locale,
          title: `${now ? 'Update' : 'Add'} the ${l.locale} ${list(d.fields)}`,
          detail: `Version ${state.version.versionString}`,
        });
        changes++;
      }
    }
    if (l.info && Object.keys(l.info).length) {
      if (!state.info)
        throw appError(
          'INVALID_INPUT',
          'The app name and subtitle can only be translated while a new version is being prepared.',
        );
      const now = state.info.locales.find((x) => x.locale === l.locale);
      if (!now && !l.info.name)
        throw appError(
          'INVALID_INPUT',
          `A new locale needs a name: add info.name for ${l.locale}.`,
        );
      const d = diff(now, l.info);
      if (d.fields.length) {
        plan.add({
          kind: LOCALIZATION_STEP.info,
          input: InfoLocaleStepSchema.parse({
            appInfoId: state.info.id,
            locale: l.locale,
            after: d.after,
            before: d.was,
          }),
          change: now ? 'update' : 'create',
          group: l.locale,
          title: `${now ? 'Update' : 'Add'} the ${l.locale} ${list(d.fields)}`,
          detail: Object.values(d.after).join(' · '),
        });
        changes++;
      }
    }
    for (const s of l.subscriptions ?? []) {
      const sub = state.subscriptions.find((x) => x.productId === s.productId);
      if (!sub)
        throw appError('NOT_FOUND', `No subscription ${s.productId}. Use get_localizations.`);
      const now = sub.locales.find((x) => x.locale === l.locale);
      const d = diff(now, {
        name: s.name,
        ...(s.description ? { description: s.description } : {}),
      });
      if (!d.fields.length) continue;
      plan.add({
        kind: LOCALIZATION_STEP.subscription,
        input: SubscriptionLocaleStepSchema.parse({
          subscriptionId: sub.id,
          locale: l.locale,
          after: { name: s.name, ...(s.description ? { description: s.description } : {}) },
          before: { name: now?.name ?? null, description: now?.description ?? null },
        }),
        change: now ? 'update' : 'create',
        group: l.locale,
        title: `${now ? 'Update' : 'Add'} ${l.locale} text for ${sub.name}`,
        detail: s.description ? `${s.name} · ${s.description}` : s.name,
      });
      changes++;
    }
  }
  if (!changes)
    throw appError('INVALID_INPUT', 'Every locale already has this text. Nothing to change.');
  return plan.finalize();
}
