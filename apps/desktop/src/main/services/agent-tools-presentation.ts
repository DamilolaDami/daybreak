import { defineTool } from '@daybreak/agent';
import {
  ChatCardInputSchema,
  ChatCardSchema,
  type ChatCard,
  type AppEvent,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';

interface PresentationDeps {
  interactions: { currentTurn(): string | null };
  broadcast(event: AppEvent): void;
}
export function presentChatCard(
  deps: PresentationDeps,
  card: ChatCard,
  expectedTurn?: string | null,
) {
  const turnId = deps.interactions.currentTurn();
  if (!turnId || (expectedTurn !== undefined && expectedTurn !== turnId)) return;
  deps.broadcast({ type: 'agent.presentation', turnId, card: ChatCardSchema.parse(card) });
}
export function buildPresentationTools(deps: PresentationDeps) {
  return [
    defineTool({
      name: 'present_in_chat',
      title: 'Presenting a card',
      readOnly: true,
      description:
        'Present or update a rich, view-only chat card. Reuse the same id to update that card in the current turn. Blocks: markdown, metrics, line/bar chart, table, callout, checklist, collapsible details. Give a source for every numeric block; use only values actually read from tools or supplied by the user. Integer values only: money is micros, percent is basis points (10000 = 100%); do not mix currencies in one block. Missing chart data is null, never zero. Actions only navigate to apps/settings/plans or send another ordinary agent prompt when clicked; they cannot apply, approve or discard anything. Never include HTML, scripts, CSS, secrets or executable tool calls. Cite evidence and separate facts from hypotheses. Prefer this over writing JSON into prose. Tool-origin sales/release charts are shown automatically, so do not duplicate them.',
      input: ChatCardInputSchema,
      run: async (input) => {
        if (!deps.interactions.currentTurn()) throw appError('UNAVAILABLE', 'No active chat turn.');
        presentChatCard(deps, { ...input, origin: 'agent', presentedAt: Date.now() });
        return {
          presented: input.id,
          message:
            'Shown as a view-only card. No store or repo changes were made; this does not approve a plan.',
        };
      },
    }),
  ];
}
