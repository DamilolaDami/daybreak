import { z } from 'zod';
import { appError } from '@daybreak/core';
import { ASC_BASE } from './index';
import { priceTargets, rel, type AscHttp } from './subscriptions';

/**
 * Change a live subscription's price for new subscribers only. Each territory
 * gets a new subscriptionPrice with preserveCurrentPrice, so people already
 * subscribed keep what they pay. Re-running skips territories that already
 * have this price scheduled (or in effect) from the same start date.
 */
const Doc = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.object({ startDate: z.string().nullable().optional() }).optional(),
      relationships: z
        .object({
          territory: z.object({ data: z.object({ id: z.string() }).nullable() }).optional(),
          subscriptionPricePoint: z
            .object({ data: z.object({ id: z.string() }).nullable() })
            .optional(),
        })
        .optional(),
    }),
  ),
  links: z.object({ next: z.string().optional() }).optional(),
});

async function existingPrices(http: AscHttp, subscriptionId: string) {
  const out: { territory: string; pointId: string; startDate: string | null }[] = [];
  let next: string | undefined =
    `${ASC_BASE}/v1/subscriptions/${subscriptionId}/prices?include=territory,subscriptionPricePoint&fields[subscriptionPrices]=startDate,territory,subscriptionPricePoint&limit=200`;
  for (let i = 0; next && i < 50; i++) {
    const r = Doc.safeParse(await http.get(next));
    if (!r.success)
      throw appError('STORE_REJECTED', 'App Store Connect sent an unexpected response.');
    for (const p of r.data.data) {
      const territory = p.relationships?.territory?.data?.id;
      const pointId = p.relationships?.subscriptionPricePoint?.data?.id;
      if (territory && pointId)
        out.push({ territory, pointId, startDate: p.attributes?.startDate ?? null });
    }
    next = r.data.links?.next;
  }
  return out;
}

export async function changePriceForNewSubscribers(
  http: AscHttp,
  ascAppId: string,
  input: { productId: string; usdPrice: string; startDate: string | null },
): Promise<{ created: number; skipped: number }> {
  if (input.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate))
    throw appError('INVALID_INPUT', 'The start date must look like 2026-12-20.');
  const { subscriptionId, targets } = await priceTargets(http, ascAppId, input);
  const existing = await existingPrices(http, subscriptionId);
  let created = 0;
  for (const t of targets) {
    const done = existing.some(
      (e) =>
        e.territory === t.territory &&
        e.pointId === t.pointId &&
        (input.startDate === null || e.startDate === input.startDate),
    );
    if (done) continue;
    await http.post('/v1/subscriptionPrices', {
      data: {
        type: 'subscriptionPrices',
        attributes: {
          preserveCurrentPrice: true,
          ...(input.startDate ? { startDate: input.startDate } : {}),
        },
        relationships: {
          subscription: rel('subscriptions', subscriptionId),
          territory: rel('territories', t.territory),
          subscriptionPricePoint: rel('subscriptionPricePoints', t.pointId),
        },
      },
    });
    created++;
  }
  return { created, skipped: targets.length - created };
}
