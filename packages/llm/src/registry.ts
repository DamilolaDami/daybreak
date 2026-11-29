import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, type LanguageModel } from 'ai';
import {
  appError,
  type LanguageModelPort,
  type ModelTask,
  type SecretRef,
  type SecretStore,
} from '@daybreak/core';

export type ModelConfig =
  | { provider: 'anthropic' | 'openai' | 'google'; model: string; keyRef: SecretRef }
  | { provider: 'openai-compatible'; model: string; baseURL: string; keyRef?: SecretRef };

const required = (key: string | null): string => {
  if (!key) throw appError('AUTH_EXPIRED', 'No API key saved for this provider.');
  return key;
};

export async function resolveModel(cfg: ModelConfig, secrets: SecretStore): Promise<LanguageModel> {
  const key = cfg.keyRef ? await secrets.get(cfg.keyRef) : null;
  switch (cfg.provider) {
    case 'anthropic':
      return createAnthropic({ apiKey: required(key) })(cfg.model);
    case 'openai':
      return createOpenAI({ apiKey: required(key) })(cfg.model);
    case 'google':
      return createGoogleGenerativeAI({ apiKey: required(key) })(cfg.model);
    case 'openai-compatible':
      return createOpenAI({ baseURL: cfg.baseURL, apiKey: key ?? 'local' })(cfg.model);
  }
}

const isLocal = (cfg: ModelConfig) =>
  cfg.provider === 'openai-compatible' &&
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(cfg.baseURL);

/** BYOK backend for `LanguageModelPort`, routed per task. */
export function createApiModelPort(deps: {
  configFor: (task: ModelTask) => ModelConfig;
  secrets: SecretStore;
}): LanguageModelPort {
  return {
    async generate({ task, system, prompt, signal }) {
      const cfg = deps.configFor(task);
      const res = await generateText({
        model: await resolveModel(cfg, deps.secrets),
        system,
        prompt,
        ...(signal ? { abortSignal: signal } : {}),
      });
      return {
        text: res.text,
        usage: {
          inputTokens: res.usage.inputTokens ?? 0,
          outputTokens: res.usage.outputTokens ?? 0,
        },
        billing: isLocal(cfg) ? 'local' : 'api',
      };
    },
  };
}
