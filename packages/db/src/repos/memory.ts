import { randomUUID } from 'node:crypto';
import { count, desc, eq, isNull, or } from 'drizzle-orm';
import {
  MEMORY_LIMIT,
  MemorySchema,
  MemoryTextSchema,
  type Memory,
  type MemorySource,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { DB } from '../open';
import { agentMemory } from '../schema';

const toMemory = (r: typeof agentMemory.$inferSelect): Memory => MemorySchema.parse(r);

/** The agent's notes. The worker is the only writer; every write comes from the user. */
export function createMemoryRepo(db: DB, clock: { now(): number } = { now: Date.now }) {
  return {
    /** Every note, or one app's notes plus the ones for every app. Newest first. */
    list(appId?: string): Memory[] {
      const q = db.select().from(agentMemory);
      const rows = appId ? q.where(or(eq(agentMemory.appId, appId), isNull(agentMemory.appId))) : q;
      return rows.orderBy(desc(agentMemory.updatedAt)).limit(MEMORY_LIMIT).all().map(toMemory);
    },

    add(input: { appId: string | null; text: string; source: MemorySource }): Memory {
      const total = db.select({ n: count() }).from(agentMemory).get()?.n ?? 0;
      if (total >= MEMORY_LIMIT)
        throw appError(
          'INVALID_INPUT',
          `Daybreak keeps up to ${MEMORY_LIMIT} notes. Delete some first.`,
        );
      const t = clock.now();
      const row = {
        id: randomUUID(),
        appId: input.appId,
        text: MemoryTextSchema.parse(input.text),
        source: input.source,
        createdAt: t,
        updatedAt: t,
      };
      db.insert(agentMemory).values(row).run();
      return toMemory(row);
    },

    update(id: string, text: string): Memory {
      const row = db
        .update(agentMemory)
        .set({ text: MemoryTextSchema.parse(text), updatedAt: clock.now() })
        .where(eq(agentMemory.id, id))
        .returning()
        .get();
      if (!row) throw appError('NOT_FOUND', 'That note no longer exists.');
      return toMemory(row);
    },

    delete(id: string): void {
      db.delete(agentMemory).where(eq(agentMemory.id, id)).run();
    },
  };
}
export type MemoryRepo = ReturnType<typeof createMemoryRepo>;
