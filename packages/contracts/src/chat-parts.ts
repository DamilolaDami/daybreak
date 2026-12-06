import { ChatCardSchema } from './chat-presentation';
import { z } from 'zod';
import { AppProposalSchema } from './events';
import { AskUserRequestSchema, AskUserResponseSchema } from './interaction';
import { MemoryProposalSchema } from './memory';
import { CommandRunViewSchema } from './app-command';

/** Saved cards are validated on both IPC reads and writes, including after reload. */
export const ChatPartSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({ kind: z.literal('error'), text: z.string() }),
  z.object({ kind: z.literal('presentation'), card: ChatCardSchema }),
  z.object({
    kind: z.literal('tool'),
    id: z.string(),
    name: z.string(),
    status: z.enum(['running', 'done', 'error']),
    input: z.unknown().optional(),
    output: z.string().optional(),
  }),
  z.object({
    kind: z.literal('proposal'),
    proposal: AppProposalSchema,
    state: z.enum(['open', 'opened', 'dismissed']),
  }),
  z.object({
    kind: z.literal('memory'),
    proposal: MemoryProposalSchema,
    state: z.enum(['open', 'saved', 'dismissed']),
  }),
  z.object({
    kind: z.literal('plan'),
    plan: z.object({ id: z.string(), title: z.string(), appName: z.string(), summary: z.string() }),
  }),
  z.object({ kind: z.literal('command'), run: CommandRunViewSchema }),
  z.object({
    kind: z.literal('question'),
    request: AskUserRequestSchema,
    response: AskUserResponseSchema.optional(),
  }),
]);
export type ChatPart = z.infer<typeof ChatPartSchema>;
