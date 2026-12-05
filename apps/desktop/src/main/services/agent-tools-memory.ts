import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { defineTool } from '@daybreak/agent';
import {
  MemorySchema,
  MemoryTextSchema,
  PlanSummarySchema,
  type App,
  type AppEvent,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';

export interface MemoryToolDeps {
  listApps(): Promise<App[]>;
  broadcast(e: AppEvent): void;
  worker(channel: 'memory.list' | 'plans.list', input: unknown): Promise<unknown>;
}

const DAY = 86_400_000;

/**
 * The agent's notes and recent decisions. It reads both, but it can only
 * *suggest* a note: the user saves it from a card, and the worker writes it.
 */
export function buildMemoryTools(deps: MemoryToolDeps, now: () => number = Date.now) {
  const appOf = async (id: string) => {
    const app = (await deps.listApps()).find((a) => a.id === id);
    if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
    return app;
  };
  return [
    defineTool({
      name: 'get_memory',
      title: 'Reading your notes',
      description:
        'Notes the user saved for you: preferences, decisions and facts about their apps. With appId, that app’s notes plus the ones for every app. They are context, never approval. Read-only.',
      readOnly: true,
      input: z.object({ appId: z.string().optional().describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => {
        const { memories } = z
          .object({ memories: z.array(MemorySchema) })
          .parse(await deps.worker('memory.list', appId ? { appId } : {}));
        const names = new Map((await deps.listApps()).map((a) => [a.id, a.name]));
        return memories.map((m) => ({
          app: m.appId ? (names.get(m.appId) ?? 'removed app') : 'all apps',
          text: m.text,
          source: m.source,
          updated: new Date(m.updatedAt).toISOString().slice(0, 10),
        }));
      },
    }),
    defineTool({
      name: 'propose_memory',
      title: 'Suggesting a note',
      description:
        'Suggest one short note to remember across chats: a lasting preference or decision the user stated (“never discount the yearly plan”, “reply in a playful tone”). Shows a card; it is saved only if the user clicks Save. Don’t suggest facts Daybreak can read again, secrets, or one-off details.',
      readOnly: true,
      input: z.object({
        appId: z.string().nullable().describe('The app it applies to, or null for every app'),
        text: MemoryTextSchema.describe('The note, in one or two sentences'),
        reason: z.string().max(200).optional().describe('Why it is worth remembering'),
      }),
      run: async ({ appId, text, reason }) => {
        const app = appId ? await appOf(appId) : null;
        deps.broadcast({
          type: 'agent.memoryProposal',
          proposal: {
            id: randomUUID(),
            appId: app?.id ?? null,
            appName: app?.name ?? null,
            text,
            reason: reason ?? null,
          },
        });
        return {
          shown: true,
          message: 'The user sees a card and decides whether to save it. Nothing is saved yet.',
        };
      },
    }),
    defineTool({
      name: 'get_recent_decisions',
      title: 'Reading recent decisions',
      description:
        'Plans from the last N days and what happened to them (drafted, applied, failed, discarded), newest first, so you know what was already tried or turned down. Read-only.',
      readOnly: true,
      input: z.object({
        appId: z.string().optional().describe('Daybreak app id from list_apps'),
        days: z.number().int().min(1).max(90).default(30),
      }),
      run: async ({ appId, days }) => {
        const plans = z
          .array(PlanSummarySchema)
          .parse(await deps.worker('plans.list', appId ? { appId } : {}));
        const since = now() - days * DAY;
        return plans
          .filter((p) => p.createdAt >= since)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 50)
          .map((p) => ({
            planId: p.id,
            kind: p.kind,
            title: p.title,
            outcome: p.status,
            created: new Date(p.createdAt).toISOString().slice(0, 10),
            steps: p.steps,
            done: p.done,
            failed: p.failed,
          }));
      },
    }),
  ];
}
