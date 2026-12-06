import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  contract,
  MAX_SCHEDULED_PROMPTS,
  ScheduledPromptDraftSchema,
  ScheduledRunSchema,
  type App,
  type ScheduledPrompt,
} from '@daybreak/contracts';
import { appError, nextRunAfter } from '@daybreak/core';
import type { SettingsRepo } from '@daybreak/db';

/**
 * Scheduled prompts are stored here (the worker is the only DB writer); main
 * runs them as unattended agent turns, which can only leave draft plans.
 */
const KEY = 'agent.schedules';
const Stored = z.array(
  ScheduledPromptDraftSchema.extend({
    id: z.string().uuid(),
    createdAt: z.number().int(),
    lastRun: ScheduledRunSchema.nullable(),
  }),
);
type StoredPrompt = z.infer<typeof Stored>[number];
/** A run that never reported back (Daybreak quit mid-run) stops blocking after this. */
const STUCK_MS = 45 * 60_000;

export interface ScheduleDeps {
  settings: SettingsRepo;
  apps: { get(id: string): App | null };
  /** Over the monthly model budget: scheduled work pauses before it starts. */
  overBudget(): boolean;
  now?: () => number;
}

export function makeSchedules(deps: ScheduleDeps) {
  const now = () => deps.now?.() ?? Date.now();
  const read = () => deps.settings.get(KEY, Stored) ?? [];
  const write = (list: StoredPrompt[]) => deps.settings.set(KEY, list);
  const view = (s: StoredPrompt): ScheduledPrompt => ({
    ...s,
    nextRunAt: s.enabled ? nextRunAfter(s.cadence, s.lastRun?.at ?? s.createdAt) : null,
  });
  const running = (s: StoredPrompt) =>
    s.lastRun?.status === 'running' && now() - s.lastRun.at < STUCK_MS;

  /** Mark one as running and hand it to main, or say why it can't run. */
  function claim(s: StoredPrompt) {
    if (running(s)) return { schedule: null, reason: 'It is already running.' };
    if (s.appId && !deps.apps.get(s.appId))
      return { schedule: null, reason: 'Its app was removed.' };
    if (deps.overBudget())
      return { schedule: null, reason: 'Paused: this month’s model budget is used up.' };
    const at = now();
    write(
      read().map((x) =>
        x.id === s.id ? { ...x, lastRun: { at, status: 'running', summary: '', planIds: [] } } : x,
      ),
    );
    return {
      schedule: view({ ...s, lastRun: { at, status: 'running', summary: '', planIds: [] } }),
      reason: null,
    };
  }

  return {
    handlers: {
      'schedules.list': () => ({ schedules: read().map(view) }),
      'schedules.save': (raw: unknown) => {
        const q = contract['schedules.save'].input.parse(raw);
        if (q.draft.appId && !deps.apps.get(q.draft.appId))
          throw appError('NOT_FOUND', 'That app is no longer in Daybreak.');
        const list = read();
        const old = q.id ? list.find((s) => s.id === q.id) : undefined;
        if (q.id && !old) throw appError('NOT_FOUND', 'This scheduled prompt was removed.');
        if (!old && list.length >= MAX_SCHEDULED_PROMPTS)
          throw appError(
            'INVALID_INPUT',
            `You can schedule up to ${MAX_SCHEDULED_PROMPTS} prompts.`,
          );
        const next: StoredPrompt = old
          ? { ...old, ...q.draft }
          : { ...q.draft, id: randomUUID(), createdAt: now(), lastRun: null };
        write(old ? list.map((s) => (s.id === old.id ? next : s)) : [...list, next]);
        return view(next);
      },
      'schedules.remove': (raw: unknown) => {
        const { id } = contract['schedules.remove'].input.parse(raw);
        write(read().filter((s) => s.id !== id));
        return { ok: true as const };
      },
    },
    internal: {
      /** The next enabled prompt whose time has come, claimed for one run. */
      'schedules.claimDue': () => {
        const due = read().find(
          (s) =>
            s.enabled &&
            !running(s) &&
            nextRunAfter(s.cadence, s.lastRun?.at ?? s.createdAt) <= now(),
        );
        if (!due) return { schedule: null, reason: null };
        const r = claim(due);
        // Skipped runs still count, so a paused prompt doesn't retry every minute.
        if (!r.schedule)
          finish({ id: due.id, status: 'skipped', summary: r.reason ?? '', planIds: [] });
        return r;
      },
      /** "Run now" from settings. */
      'schedules.claim': (raw: unknown) => {
        const { id } = z.object({ id: z.string().uuid() }).parse(raw);
        const s = read().find((x) => x.id === id);
        if (!s) throw appError('NOT_FOUND', 'This scheduled prompt was removed.');
        return claim(s);
      },
      'schedules.finish': (raw: unknown) => finish(raw),
    },
  };

  function finish(raw: unknown) {
    const q = ScheduledRunSchema.omit({ at: true }).extend({ id: z.string().uuid() }).parse(raw);
    write(
      read().map((s) =>
        s.id === q.id
          ? {
              ...s,
              lastRun: {
                at: s.lastRun?.at ?? now(),
                status: q.status,
                summary: q.summary.slice(0, 2_000),
                planIds: q.planIds,
              },
            }
          : s,
      ),
    );
    return { ok: true as const };
  }
}
