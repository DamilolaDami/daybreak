import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  contract,
  ScheduledPromptSchema,
  type App,
  type AppEvent,
  type ScheduledPrompt,
} from '@daybreak/contracts';
import { toAppError } from '@daybreak/core';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import type { AgentInteractions } from './agent-interactions';

/** How often main looks for a scheduled prompt that is due. */
export const SCHEDULE_TICK_MS = 60_000;

const Claimed = z.object({
  schedule: ScheduledPromptSchema.nullable(),
  reason: z.string().nullable(),
});

/**
 * The user's own words, framed for a run nobody is watching. The prompt is
 * trusted (the user wrote it in Settings); the guard rails say what an
 * unattended run may do: read, and draft plans that wait for approval.
 */
export function scheduledMessage(s: ScheduledPrompt, app: App | null): string {
  return [
    '[Daybreak: scheduled task. The user is not here. You can read anything; every change you',
    'propose is saved as a draft plan they review later, and nothing is approved or applied.',
    'Do not ask questions: when something is unclear, do the safe part and say what is left.',
    'Finish with one to three sentences on what you drafted, or that nothing needed doing.]',
    app ? `[Daybreak: this task is about the app "${app.name}" (appId ${app.id})]` : '',
    '',
    s.prompt,
  ]
    .filter((l, i) => l || i === 5)
    .join('\n');
}

export function makeScheduledPrompts(deps: {
  worker(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
  interactions: AgentInteractions;
  listApps(): Promise<App[]>;
  broadcast(event: AppEvent): void;
  warn(message: string): void;
}) {
  let busy = false;

  async function run(s: ScheduledPrompt) {
    const turnId = `schedule-${randomUUID()}`;
    deps.interactions.begin(turnId, { unattended: true });
    let status: 'drafted' | 'nothing' | 'failed' = 'failed';
    let summary: string;
    let planIds: string[];
    try {
      const app = s.appId ? ((await deps.listApps()).find((a) => a.id === s.appId) ?? null) : null;
      const reply = contract['agent.send'].output.parse(
        await deps.worker('agent.send', {
          engine: s.engine,
          turnId,
          message: scheduledMessage(s, app),
          sessionId: null,
        }),
      );
      planIds = deps.interactions.draftedPlans().slice(0, 20);
      status = planIds.length ? 'drafted' : 'nothing';
      summary = reply.text.trim().slice(-2_000);
    } catch (err) {
      planIds = deps.interactions.draftedPlans().slice(0, 20);
      summary = toAppError(err).message;
    } finally {
      deps.interactions.end(turnId);
    }
    await deps.worker('schedules.finish', { id: s.id, status, summary, planIds });
    deps.broadcast({
      type: 'schedule.finished',
      scheduleId: s.id,
      prompt: s.prompt.slice(0, 200),
      status,
      planIds,
    });
  }

  /** Start a claimed run unless a chat turn is live; a busy chat just waits a tick. */
  async function start(claim: () => Promise<unknown>) {
    if (busy || deps.interactions.currentTurn())
      return { started: false, reason: 'The agent is busy. Try again when the chat is done.' };
    busy = true;
    let c: z.infer<typeof Claimed>;
    try {
      c = Claimed.parse(await claim());
    } catch (err) {
      busy = false;
      throw err;
    }
    const schedule = c.schedule;
    if (!schedule) {
      busy = false;
      return { started: false, reason: c.reason };
    }
    void run(schedule)
      .catch((err: unknown) => deps.warn(toAppError(err).message))
      .finally(() => {
        busy = false;
      });
    return { started: true, reason: null };
  }

  return {
    tick: () =>
      start(() => deps.worker('schedules.claimDue', {})).catch((err: unknown) =>
        deps.warn(toAppError(err).message),
      ),
    runNow: (raw: unknown) => {
      const { id } = contract['schedules.runNow'].input.parse(raw);
      return start(() => deps.worker('schedules.claim', { id }));
    },
  };
}
