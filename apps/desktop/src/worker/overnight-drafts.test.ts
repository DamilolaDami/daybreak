import { describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { DailyBriefSchema, type AppEvent, type Plan, type Review } from '@daybreak/contracts';
import { prepareBriefDrafts, withPrepared } from './overnight-drafts';

const review = (id: string, rating: number, createdAt: number, body = 'Great app, works well') =>
  ({ id, appId: 'a1', rating, createdAt, title: null, body, status: 'new' }) as Review;
const brief = DailyBriefSchema.parse({
  generatedAt: 100,
  since: 0,
  headline: 'Two things',
  summary: [],
  top: [
    {
      id: 'unhappy:a1',
      kind: 'unhappy_reviews',
      title: 'Answer 2 unhappy reviews',
      why: '“Broken”',
      action: 'Reply',
      appId: 'a1',
      target: { type: 'reviews', appId: 'a1' },
      score: 82,
    },
    {
      id: 'crash:a1',
      kind: 'crash',
      title: 'A crash is spiking',
      why: 'x',
      action: 'See crash',
      appId: 'a1',
      target: { type: 'crashes', appId: 'a1' },
      score: 90,
    },
  ],
  more: 0,
  apps: [],
  wins: [],
  muted: { apps: 0, shortReviews: 0 },
});

function setup(rules: object = {}) {
  const values = new Map<string, unknown>([
    ['brief.latest', brief],
    ['brief.rules', rules],
  ]);
  const settings = {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  } as unknown as Parameters<typeof prepareBriefDrafts>[0]['settings'];
  const all = [
    ...Array.from({ length: 7 }, (_, i) => review(`low${i}`, 1, i)),
    review('happy', 5, 50),
  ];
  const prepareReplies = vi.fn(async (_appId: string, ids: string[]) =>
    ids.length ? ({ id: 'plan1', steps: ids.map((id) => ({ id })) } as unknown as Plan) : null,
  );
  const events: AppEvent[] = [];
  const deps = {
    settings,
    reviews: { list: () => ({ items: all }) },
    workflow: { prepareReplies },
    emit: (e: AppEvent) => void events.push(e),
  };
  return { deps, prepareReplies, events, settings };
}

describe('overnight drafts', () => {
  it('drafts only the brief’s review tasks, newest five, once per brief', async () => {
    const s = setup();
    await prepareBriefDrafts(s.deps);
    expect(s.prepareReplies).toHaveBeenCalledTimes(1);
    expect(s.prepareReplies).toHaveBeenCalledWith('a1', ['low6', 'low5', 'low4', 'low3', 'low2']);
    expect(s.events).toEqual([{ type: 'brief.prepared', plans: 1, error: null }]);
    await prepareBriefDrafts(s.deps);
    expect(s.prepareReplies).toHaveBeenCalledTimes(1);
    const shown = withPrepared(brief, s.settings, {
      list: () => [{ id: 'plan1', status: 'draft' }] as never,
    });
    expect(shown.prepared).toEqual([
      { taskId: 'unhappy:a1', planId: 'plan1', count: 5, status: 'draft' },
    ]);
    // A newer brief doesn't inherit yesterday's plans.
    expect(
      withPrepared({ ...brief, generatedAt: 200 }, s.settings, { list: () => [] }).prepared,
    ).toEqual([]);
  });

  it('does nothing when turned off, and records a model failure without throwing', async () => {
    const off = setup({ prepareDrafts: false });
    await prepareBriefDrafts(off.deps);
    expect(off.prepareReplies).not.toHaveBeenCalled();
    const failing = setup();
    failing.prepareReplies.mockRejectedValueOnce(new Error('Monthly cap reached'));
    await prepareBriefDrafts(failing.deps);
    expect(failing.events.at(-1)).toMatchObject({ type: 'brief.prepared', plans: 0 });
    expect((failing.events.at(-1) as { error: string | null }).error).toBeTruthy();
  });
});
