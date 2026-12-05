import { z } from 'zod';

/** What the agent should remember across chats. Saved only by the user (ADR 0019). */
export const MemoryTextSchema = z
  .string()
  .trim()
  .min(3, 'Write at least a few words')
  .max(500, 'Keep a note under 500 characters');

export const MemorySourceSchema = z.enum(['user', 'agent']);
export type MemorySource = z.infer<typeof MemorySourceSchema>;

export const MemorySchema = z.object({
  id: z.string().uuid(),
  /** null: applies to every app. */
  appId: z.string().uuid().nullable(),
  text: MemoryTextSchema,
  /** Who wrote it: the user, or the agent (and the user confirmed it). */
  source: MemorySourceSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type Memory = z.infer<typeof MemorySchema>;

/** A note the agent suggests remembering; nothing is saved until the user says so. */
export const MemoryProposalSchema = z.object({
  id: z.string().uuid(),
  appId: z.string().uuid().nullable(),
  appName: z.string().nullable(),
  text: MemoryTextSchema,
  reason: z.string().max(200).nullable(),
});
export type MemoryProposal = z.infer<typeof MemoryProposalSchema>;

/** Most notes kept; the oldest beyond this aren't shown to the agent. */
export const MEMORY_LIMIT = 200;

/** IPC channels for notes; spread into the main contract in ipc.ts. */
export const memoryContract = {
  /** Every note, or one app's notes plus the global ones. */
  'memory.list': {
    input: z.object({ appId: z.string().uuid().optional() }),
    output: z.object({ memories: z.array(MemorySchema) }),
  },
  /** The user writes a note, or confirms one the agent proposed. */
  'memory.save': {
    input: z.object({
      appId: z.string().uuid().nullable(),
      text: MemoryTextSchema,
      source: MemorySourceSchema,
    }),
    output: MemorySchema,
  },
  'memory.update': {
    input: z.object({ id: z.string().uuid(), text: MemoryTextSchema }),
    output: MemorySchema,
  },
  'memory.delete': {
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ ok: z.literal(true) }),
  },
} as const;
