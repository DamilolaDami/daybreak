import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { App } from '@daybreak/contracts';
import type { SettingsRepo } from '@daybreak/db';
import { makeSchedules } from './scheduled-prompts';

const A = '00000000-0000-4000-8000-0000000000a1';
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

function setup(over: { overBudget?: boolean } = {}) {
  const values = new Map<string, unknown>();
  const settings = {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const v = values.get(key);
      return v === undefined ? null : schema.parse(v);
    },
    set: (key: string, value: unknown) => void values.set(key, value),
  } as unknown as SettingsRepo;
  let now = at(6, 12); // Sunday noon
  const s = makeSchedules({
    settings,
    apps: { get: (id) => (id === A ? ({ id: A, name: 'Tally' } as App) : null) },
    overBudget: () => over.overBudget ?? false,
    now: () => now,
  });
  const save = () =>
    s.handlers['schedules.save']({
      id: null,
      draft: {
        prompt: 'Draft replies to 1–2★ reviews',
        appId: A,
        cadence: { every: 'week', weekday: 1, hour: 9 },
      },
    });
  return { s, save, setNow: (t: number) => (now = t) };
}

describe('scheduled prompts store', () => {
  it('saves a prompt with its next run, and claims it once when due', () => {
    const { s, save, setNow } = setup();
    const saved = save();
    expect(saved).toMatchObject({
      engine: 'claude',
      enabled: true,
      lastRun: null,
      nextRunAt: at(7, 9),
    });
    expect(s.internal['schedules.claimDue']()).toEqual({ schedule: null, reason: null });

    setNow(at(7, 9, 1));
    const claimed = s.internal['schedules.claimDue']();
    expect(claimed.schedule?.id).toBe(saved.id);
    expect(claimed.schedule?.lastRun?.status).toBe('running');
    // A running prompt isn't claimed twice.
    expect(s.internal['schedules.claimDue']().schedule).toBeNull();

    s.internal['schedules.finish']({
      id: saved.id,
      status: 'drafted',
      summary: 'Drafted 4 replies.',
      planIds: ['p1'],
    });
    const [row] = s.handlers['schedules.list']().schedules;
    expect(row?.lastRun).toMatchObject({ at: at(7, 9, 1), status: 'drafted', planIds: ['p1'] });
    expect(row?.nextRunAt).toBe(at(14, 9));
  });

  it('skips a due run over budget and records why', () => {
    const { s, save, setNow } = setup({ overBudget: true });
    save();
    setNow(at(7, 9, 1));
    expect(s.internal['schedules.claimDue']().schedule).toBeNull();
    expect(s.handlers['schedules.list']().schedules[0]?.lastRun).toMatchObject({
      status: 'skipped',
      summary: 'Paused: this month’s model budget is used up.',
    });
  });

  it('runs one now on request, and paused prompts have no next run', () => {
    const { s, save } = setup();
    const saved = save();
    expect(s.internal['schedules.claim']({ id: saved.id }).schedule?.id).toBe(saved.id);
    const paused = s.handlers['schedules.save']({
      id: saved.id,
      draft: { ...saved, enabled: false },
    });
    expect(paused.nextRunAt).toBeNull();
    s.handlers['schedules.remove']({ id: saved.id });
    expect(s.handlers['schedules.list']().schedules).toEqual([]);
  });
});
