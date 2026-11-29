import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { WeeklyRecapSchema, type Plan, type PlanStep } from '@daybreak/contracts';
import type { AuditReader, SettingsRepo } from '@daybreak/db';
import { appliedChanges, recapDue } from './weekly-recap';

const APP = '00000000-0000-4000-8000-0000000000a1';
const DAY = 86_400_000;

const settingsWith = (values: Map<string, unknown>) =>
  ({
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  }) as unknown as SettingsRepo;

const step = (input: object): PlanStep => ({
  id: crypto.randomUUID(),
  ordinal: 0,
  kind: 'asc.listing.update',
  input: {
    target: 'info',
    localizationId: 'L',
    field: 'subtitle',
    before: 'a',
    after: 'b',
    ...input,
  },
  destructive: false,
  status: 'done',
  title: 't',
  detail: '',
  change: 'update',
  group: 'g',
  result: { changed: true },
});
const plan = (id: string, kind: string, steps: PlanStep[]): Plan => ({
  id,
  appId: APP,
  kind,
  title: `Plan ${id}`,
  goal: '',
  status: 'succeeded',
  steps,
  confirmedDestructive: [],
  createdAt: 0,
  approvedAt: 0,
});

describe('your changes, for the sales chart', () => {
  it('marks listing edits undoable until they are put back, and skips replies', () => {
    const NOW = Date.UTC(2026, 10, 27, 12);
    const plans = new Map<string, Plan>([
      ['p-listing', plan('p-listing', 'listing', [step({})])],
      ['p-undo', plan('p-undo', 'listing', [step({ revertOf: 'p-old' })])],
      ['p-old', plan('p-old', 'listing', [step({})])],
      ['p-release', plan('p-release', 'release', [])],
      ['p-replies', plan('p-replies', 'replies', [])],
    ]);
    const audit = {
      appliedPlans: () =>
        ['p-listing', 'p-undo', 'p-release', 'p-replies', 'p-old'].map((planId, i) => ({
          appId: APP,
          planId,
          at: NOW - i * DAY,
          steps: 1,
        })),
    } as unknown as AuditReader;
    const out = appliedChanges(APP, 30, {
      audit,
      plans: { get: (id) => plans.get(id) ?? null, list: () => [] },
      now: () => NOW,
    });
    expect(out.map((c) => [c.planId, c.undoable, c.revertOf])).toEqual([
      ['p-listing', true, null],
      ['p-undo', false, 'p-old'],
      ['p-release', false, null],
      ['p-old', false, null],
    ]);
    expect(out[0]?.date).toBe('2026-11-27');
  });
});

describe('weekly recap schedule', () => {
  const fri = new Date(2026, 10, 27, 16).getTime();
  const due = (now: number, values = new Map<string, unknown>()) =>
    recapDue({ settings: settingsWith(values), now: () => now });

  it('is due from Friday afternoon over the weekend, once', () => {
    expect(due(fri - 3_600_000)).toBe(false);
    expect(due(fri + 3_600_000)).toBe(true);
    expect(due(fri + 2 * DAY)).toBe(true);
    // Monday is too late for "this week".
    expect(due(fri + 3 * DAY + 3_600_000)).toBe(false);
    const done = new Map<string, unknown>([
      [
        'recap.latest',
        WeeklyRecapSchema.parse({
          generatedAt: fri + 60_000,
          since: fri - 7 * DAY,
          headline: 'A steady week',
          highlights: [],
          totals: {
            downloads: null,
            previousDownloads: null,
            reviews: 0,
            rating: null,
            replies: 0,
            plansApplied: 0,
          },
          apps: [],
        }),
      ],
    ]);
    expect(due(fri + 3_600_000, done)).toBe(false);
  });

  it('can be turned off', () => {
    const off = new Map<string, unknown>([['brief.rules', { weeklyRecap: false }]]);
    expect(due(fri + 3_600_000, off)).toBe(false);
  });
});
