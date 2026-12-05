import {
  AGE_RATING_FIELDS,
  AppStoreChangesSchema,
  AppStoreStepSchema,
  type AppStoreChanges,
  type AppStoreSettings,
  type Plan,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const APP_INFO_STEP = 'asc.appInfo.update';
export const AGE_RATING_STEP = 'asc.ageRating.update';

export function buildAppStoreSettingsPlan(input: {
  appId: string;
  appName: string;
  current: AppStoreSettings;
  changes: AppStoreChanges;
}): Plan {
  const { current: c } = input;
  const changes = AppStoreChangesSchema.parse(input.changes);
  if (!c.editable || !c.infoId)
    throw appError(
      'INVALID_INPUT',
      'App information can only change while a new version is being prepared.',
    );
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'app-info',
    title: `Update ${input.appName} App Store information`,
    goal: 'Update categories and age-rating answers',
  });
  const add = (kind: string, title: string, detail: string, before: unknown, after: unknown) =>
    plan.add({
      kind,
      title,
      detail,
      group: 'App Store information',
      change: 'update',
      input: AppStoreStepSchema.parse({
        infoId: c.infoId,
        declarationId: c.declarationId,
        before,
        after,
      }),
    });
  if (changes.categories) {
    const next = changes.categories;
    for (const id of [next.primaryCategory, next.secondaryCategory])
      if (id && !c.categories.some((v) => v.id === id))
        throw appError('INVALID_INPUT', 'Choose an available category.');
    if (
      c.primaryCategory !== next.primaryCategory ||
      c.secondaryCategory !== next.secondaryCategory
    ) {
      const name = (id: string | null) =>
        c.categories.find((v) => v.id === id)?.name ?? id ?? 'None';
      add(
        APP_INFO_STEP,
        'Change App Store categories',
        `Primary: ${name(c.primaryCategory)} → ${name(next.primaryCategory)}. Secondary: ${name(c.secondaryCategory)} → ${name(next.secondaryCategory)}`,
        {
          categories: {
            primaryCategory: c.primaryCategory,
            secondaryCategory: c.secondaryCategory,
          },
        },
        { categories: next },
      );
    }
  }
  if (changes.answers) {
    if (!c.declarationId)
      throw appError('NOT_FOUND', 'Apple has no age-rating declaration for this app information.');
    const changed = AGE_RATING_FIELDS.filter(
      (f) =>
        changes.answers?.[f.key] !== undefined &&
        (c.answers[f.key] ?? null) !== changes.answers[f.key],
    );
    if (changed.length) {
      const before = Object.fromEntries(changed.map((f) => [f.key, c.answers[f.key] ?? null]));
      const after = Object.fromEntries(changed.map((f) => [f.key, changes.answers?.[f.key]]));
      const show = (v: unknown) =>
        v === null || v === undefined
          ? 'Not answered'
          : v === true
            ? 'Yes'
            : v === false
              ? 'No'
              : String(v).replaceAll('_', ' ').toLowerCase();
      add(
        AGE_RATING_STEP,
        'Update age-rating questionnaire',
        changed
          .map((f) => `${f.label}: ${show(c.answers[f.key])} → ${show(changes.answers?.[f.key])}`)
          .join('\n'),
        { answers: before },
        { answers: after },
      );
    }
  }
  const result = plan.finalize();
  if (!result.steps.length) throw appError('INVALID_INPUT', 'Nothing to change.');
  return result;
}
