import { describe, expect, it } from 'vitest';
import type { AppEvent } from '@daybreak/contracts';
import {
  briefDue,
  briefRules,
  briefTime,
  latestBrief,
  refreshBrief,
  setBriefRules,
} from './daily-brief';

function setup(now: number) {
  const kv = new Map<string, unknown>();
  const events: AppEvent[] = [];
  const settings = {
    get: (k: string, schema: { safeParse(v: unknown): { success: boolean; data?: unknown } }) => {
      const r = schema.safeParse(kv.get(k));
      return (r.success ? r.data : null) as never;
    },
    set: (k: string, v: unknown) => void kv.set(k, v),
    spentSince: () => 0,
  };
  let clock = now;
  const deps = {
    apps: { list: () => [{ id: 'a1', name: 'EatWise', ascAppId: null } as never] },
    reviews: { list: () => ({ items: [] }) },
    plans: { list: () => [] },
    sales: {
      range: () => [],
      upsert: () => undefined,
      latestAvailable: () => null,
      lastFetchedAt: () => null,
    },
    credentials: { get: () => null },
    settings: settings as never,
    emit: (e: AppEvent) => void events.push(e),
    now: () => clock,
  };
  return { deps, events, tick: (ms: number) => (clock += ms) };
}

describe('daily brief schedule', () => {
  it('is due once a day after the chosen hour, and only the scheduled one notifies', () => {
    const morning = briefTime(Date.UTC(2026, 10, 29, 12), 8);
    const s = setup(morning - 60_000);
    expect(briefDue(s.deps)).toBe(false);
    s.tick(2 * 60_000);
    expect(briefDue(s.deps)).toBe(true);
    refreshBrief(s.deps, true);
    expect(briefDue(s.deps)).toBe(false);
    expect(s.events.at(-1)).toMatchObject({ type: 'brief.ready', notify: true });

    refreshBrief(s.deps, false);
    expect(s.events.at(-1)).toMatchObject({ notify: false });
    expect(latestBrief(s.deps).headline).toBe('All quiet. Nothing needs you this morning');
  });

  it('keeps other rules when one is changed', () => {
    const s = setup(Date.now());
    setBriefRules(s.deps.settings, { hour: 7 });
    setBriefRules(s.deps.settings, { minReviewWords: 5 });
    expect(briefRules(s.deps.settings)).toMatchObject({ hour: 7, minReviewWords: 5, notify: true });
  });
});
