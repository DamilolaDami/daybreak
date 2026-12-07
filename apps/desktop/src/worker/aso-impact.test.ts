import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { AsoImpactSchema, type App, type Plan } from '@daybreak/contracts';
import type { AsoRepo, AuditReader, SettingsRepo } from '@daybreak/db';
import { readImpact } from './aso-impact';

const APP = '00000000-0000-4000-8000-0000000000a1';
const NOW = Date.UTC(2026, 10, 28, 12);
const DAY = 86_400_000;

describe('readImpact', () => {
  it('lines up applied listing changes with stored funnel rows and tracked ranks', () => {
    const values = new Map<string, unknown>([
      ['aso.keywords:' + APP, { country: 'us', keywords: ['meal planner'] }],
    ]);
    const settings = {
      get<T>(key: string, schema: z.ZodType<T>): T | null {
        const v = values.get(key);
        return v === undefined ? null : schema.parse(v);
      },
      set: () => undefined,
    } as unknown as SettingsRepo;
    const asked: unknown[] = [];
    const funnel = Array.from({ length: 30 }, (_, i) => ({
      appId: APP,
      date: new Date(NOW - (30 - i) * DAY).toISOString().slice(0, 10),
      source: 'App Store search',
      impressions: 100,
      pageViews: 10,
      gets: i < 15 ? 2 : 4,
    }));
    const aso = {
      funnel: (...a: unknown[]) => (asked.push(a), funnel),
      ranks: () => [
        { keyword: 'meal planner', country: 'us', date: '2026-11-10', rank: 20, raw: null },
        { keyword: 'meal planner', country: 'us', date: '2026-11-27', rank: 8, raw: null },
      ],
      latestFunnelDate: () => '2026-11-27',
    } as unknown as AsoRepo;
    const app = { id: APP, name: 'EatWise', ascAppId: '1', ascCredentialId: 'c' } as App;
    const plan = { id: 'p1', kind: 'listing', title: 'New keywords', steps: [] } as unknown as Plan;
    const audit = {
      appliedPlans: () => [{ appId: APP, planId: 'p1', at: NOW - 14 * DAY - DAY / 2, steps: 1 }],
    } as unknown as AuditReader;

    const out = AsoImpactSchema.parse(
      readImpact(APP, {
        apps: { list: () => [app], get: () => app },
        aso,
        settings,
        audit,
        plans: { get: (id: string) => (id === 'p1' ? plan : null), list: () => [] },
        now: () => NOW,
      }),
    );
    expect(out.setup).toBe('ready');
    expect(out.changes).toHaveLength(1);
    expect(out.changes[0]?.verdict).toBe('better');
    expect(out.changes[0]?.ranks?.movers).toEqual([
      { keyword: 'meal planner', before: 20, after: 8 },
    ]);
    expect(asked.at(-1)).toEqual([APP, '2026-08-16', '2026-11-28']);
  });
});
