import { z } from 'zod';
import { appError } from '@daybreak/core';
import type { PlayHttp } from './subscriptions';
import { discardEdit, edits, openEdit } from './tracks';

/**
 * Store listings on Google Play (title, short and full description per
 * language), through the Edits API. Each write changes one field, only when
 * the live text still matches what the plan was drafted against.
 */
export const PLAY_LISTING_LIMITS = {
  title: 30,
  shortDescription: 80,
  fullDescription: 4000,
} as const;
export type PlayListingField = keyof typeof PLAY_LISTING_LIMITS;

export interface PlayListing {
  language: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
}

const Listing = z.object({
  language: z.string(),
  title: z.string().default(''),
  shortDescription: z.string().default(''),
  fullDescription: z.string().default(''),
});
const Listings = z.object({ listings: z.array(Listing).optional() });

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw appError('STORE_REJECTED', 'Google Play sent an unexpected response.');
  return r.data;
}

async function listingsIn(http: PlayHttp, pkg: string, editId: string): Promise<PlayListing[]> {
  return parse(Listings, await http.get(`${edits(pkg)}/${editId}/listings`, pkg)).listings ?? [];
}

/** Every language's listing (read-only; the edit is discarded). */
export async function readPlayListings(http: PlayHttp, pkg: string): Promise<PlayListing[]> {
  const editId = await openEdit(http, pkg);
  try {
    return await listingsIn(http, pkg, editId);
  } finally {
    await discardEdit(http, pkg, editId);
  }
}

/** Change one field of one language's listing, if it still reads `before`. */
export async function ensurePlayListingField(
  http: PlayHttp,
  pkg: string,
  input: { language: string; field: PlayListingField; before: string; after: string },
): Promise<{ changed: boolean }> {
  if (input.after.length > PLAY_LISTING_LIMITS[input.field])
    throw appError(
      'INVALID_INPUT',
      `${input.field} is limited to ${PLAY_LISTING_LIMITS[input.field]} characters.`,
    );
  const editId = await openEdit(http, pkg);
  let committed = false;
  try {
    const current = (await listingsIn(http, pkg, editId)).find(
      (l) => l.language === input.language,
    );
    if (!current)
      throw appError('NOT_FOUND', `There’s no ${input.language} listing on Google Play.`);
    const now = current[input.field];
    if (now === input.after) return { changed: false };
    if (now !== input.before)
      throw appError(
        'STORE_REJECTED',
        `The ${input.language} ${input.field} changed on Google Play since this plan was drafted. Draft it again.`,
      );
    const res = await http.writeJson(
      'PATCH',
      `${edits(pkg)}/${editId}/listings/${encodeURIComponent(input.language)}`,
      pkg,
      { language: input.language, [input.field]: input.after },
    );
    if (!res.ok) throw appError('STORE_REJECTED', 'Google Play rejected the listing change.');
    const commit = await http.writeJson('POST', `${edits(pkg)}/${editId}:commit`, pkg, {});
    if (!commit.ok) throw appError('STORE_REJECTED', 'Google Play could not save the change.');
    committed = true;
    return { changed: true };
  } finally {
    if (!committed) await discardEdit(http, pkg, editId);
  }
}
