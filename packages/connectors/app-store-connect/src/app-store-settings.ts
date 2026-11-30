import { z } from 'zod';
import {
  AgeRatingAnswersSchema,
  AppStoreSettingsSchema,
  AppStoreStepSchema,
  type AppStoreSettings,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { categoryName, EDITABLE_INFO } from './listing';
import { q } from './release-shared';
import type { AscHttp } from './subscriptions';

const Relationship = z.object({ data: z.object({ id: z.string() }).nullable().optional() });
const Info = z.object({
  id: z.string(),
  attributes: z.object({
    state: z.string().optional(),
    appStoreState: z.string().optional(),
    appStoreAgeRating: z.string().nullable().optional(),
  }),
  relationships: z
    .object({
      primaryCategory: Relationship.optional(),
      secondaryCategory: Relationship.optional(),
    })
    .optional(),
});
const InfoDoc = z.object({
  data: z.array(Info),
  links: z.object({ next: z.string().nullable().optional() }).optional(),
});
const Categories = z.object({
  data: z.array(z.object({ id: z.string() })),
  links: z.object({ next: z.string().nullable().optional() }).optional(),
});
const Declaration = z.object({
  data: z.object({ id: z.string(), attributes: z.record(z.string(), z.unknown()) }),
});
const state = (i: z.infer<typeof Info>) =>
  i.attributes.state ?? i.attributes.appStoreState ?? 'UNKNOWN';

async function infos(http: AscHttp, appId: string) {
  const all: z.infer<typeof Info>[] = [];
  let next: string | null = q(`/v1/apps/${encodeURIComponent(appId)}/appInfos`, {
    include: 'primaryCategory,secondaryCategory',
    limit: 200,
  });
  while (next) {
    const d = InfoDoc.parse(await http.get(next));
    all.push(...d.data);
    next = d.links?.next ?? null;
  }
  return all;
}

export async function readAppStoreSettings(
  http: AscHttp,
  appId: string,
): Promise<AppStoreSettings> {
  const list = await infos(http, appId);
  const info = list.find((i) => EDITABLE_INFO.has(state(i))) ?? list[0];
  const categories: AppStoreSettings['categories'] = [];
  let next: string | null = q('/v1/appCategories', {
    'filter[platforms]': 'IOS',
    'exists[parent]': 'false',
    limit: 200,
  });
  while (next) {
    const d = Categories.parse(await http.get(next));
    categories.push(...d.data.map((c) => ({ id: c.id, name: categoryName(c.id) ?? c.id })));
    next = d.links?.next ?? null;
  }
  const raw = info
    ? await http.getOrNull(q(`/v1/appInfos/${encodeURIComponent(info.id)}/ageRatingDeclaration`))
    : null;
  const declaration = raw ? Declaration.parse(raw).data : null;
  // Apple still returns deprecated frequency names on older declarations.
  const attributes = Object.fromEntries(
    Object.entries(declaration?.attributes ?? {}).map(([k, v]) => [
      k,
      v === 'INFREQUENT_OR_MILD' ? 'INFREQUENT' : v === 'FREQUENT_OR_INTENSE' ? 'FREQUENT' : v,
    ]),
  );
  const known = Object.fromEntries(
    Object.entries(attributes).filter(([k]) => k in AgeRatingAnswersSchema.shape),
  );
  return AppStoreSettingsSchema.parse({
    infoId: info?.id ?? null,
    state: info ? state(info) : null,
    editable: Boolean(info && EDITABLE_INFO.has(state(info))),
    primaryCategory: info?.relationships?.primaryCategory?.data?.id ?? null,
    secondaryCategory: info?.relationships?.secondaryCategory?.data?.id ?? null,
    categories: categories.sort((a, b) => a.name.localeCompare(b.name)),
    ageRating: info?.attributes.appStoreAgeRating ?? null,
    declarationId: declaration?.id ?? null,
    answers: known,
  });
}

/** Only the approved-plan executor calls this. Re-read to reject stale approvals. */
export async function updateAppStoreSettings(http: AscHttp, appId: string, raw: unknown) {
  const input = AppStoreStepSchema.parse(raw);
  const current = await readAppStoreSettings(http, appId);
  if (!current.editable || current.infoId !== input.infoId)
    throw appError(
      'STORE_REJECTED',
      'The app information can no longer be edited. Reload and draft a new plan.',
    );
  if (input.after.categories) {
    const after = input.after.categories;
    for (const id of [after.primaryCategory, after.secondaryCategory])
      if (id && !current.categories.some((c) => c.id === id))
        throw appError('INVALID_INPUT', 'That category is not available for this app.');
    const same =
      current.primaryCategory === after.primaryCategory &&
      current.secondaryCategory === after.secondaryCategory;
    if (!same) {
      if (
        current.primaryCategory !== input.before.categories?.primaryCategory ||
        current.secondaryCategory !== input.before.categories.secondaryCategory
      )
        throw appError(
          'STORE_REJECTED',
          'Categories changed after this plan was drafted. Reload and draft a new plan.',
        );
      z.object({ data: Info }).parse(
        await http.patch(`/v1/appInfos/${encodeURIComponent(input.infoId)}`, {
          data: {
            type: 'appInfos',
            id: input.infoId,
            relationships: {
              primaryCategory: { data: { type: 'appCategories', id: after.primaryCategory } },
              secondaryCategory: {
                data: after.secondaryCategory
                  ? { type: 'appCategories', id: after.secondaryCategory }
                  : null,
              },
            },
          },
        }),
      );
      return { changed: true };
    }
  }
  if (input.after.answers) {
    if (!input.declarationId || current.declarationId !== input.declarationId)
      throw appError(
        'STORE_REJECTED',
        'The age-rating declaration changed. Reload and draft a new plan.',
      );
    const changes = Object.entries(input.after.answers).filter(([key, value]) => {
      const field = AgeRatingAnswersSchema.keyof().parse(key);
      const actual = current.answers[field] ?? null;
      if (actual === value) return false;
      if (actual !== (input.before.answers?.[field] ?? null))
        throw appError(
          'STORE_REJECTED',
          'An age-rating answer changed after approval. Reload and draft a new plan.',
        );
      return true;
    });
    if (changes.length) {
      Declaration.parse(
        await http.patch(`/v1/ageRatingDeclarations/${encodeURIComponent(input.declarationId)}`, {
          data: {
            type: 'ageRatingDeclarations',
            id: input.declarationId,
            attributes: Object.fromEntries(changes),
          },
        }),
      );
      return { changed: true };
    }
  }
  return { changed: false };
}
