import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { LanguageModelPort } from '@daybreak/core';
import { appError } from '@daybreak/core';
import { AppSettingsSchema, DEFAULT_SETTINGS, type ReviewPreferences } from '@daybreak/contracts';
import { runChatTurn } from '@daybreak/llm';
import type { SettingsRepo } from '@daybreak/db';

export function makeReviewModel(
  settings: SettingsRepo,
  preferences: () => ReviewPreferences,
): LanguageModelPort {
  const base = z.string().min(1).parse(process.env.DAYBREAK_AGENT_DIR);
  const cwd = join(base, 'review-workspace');
  mkdirSync(cwd, { recursive: true });
  return {
    async generate(input) {
      const now = new Date();
      const saved = settings.get('app', AppSettingsSchema) ?? DEFAULT_SETTINGS;
      const cap = saved.monthlyCapMicros;
      if (settings.spentSince(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) >= cap)
        throw appError(
          'BUDGET_EXCEEDED',
          'The monthly model budget is reached. Increase it in Settings to continue.',
        );
      const engine = preferences().engine;
      const reply = await runChatTurn({
        cli: engine,
        model: saved[engine === 'claude' ? 'claudeModel' : 'codexModel'] || undefined,
        cwd,
        system: input.system,
        prompt: input.prompt,
        sessionId: null,
        isolated: true,
        ...(input.signal ? { signal: input.signal } : {}),
      });
      settings.recordUsage({
        task: input.task,
        provider: engine,
        model:
          saved[engine === 'claude' ? 'claudeModel' : 'codexModel'] || `${engine}-subscription`,
        billing: 'subscription',
        ...reply.usage,
        costMicros: 0,
      });
      return { text: reply.text, usage: reply.usage, billing: 'subscription' };
    },
  };
}
