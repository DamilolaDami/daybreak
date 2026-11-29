import { eq, gte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { DB } from '../open';
import { llmUsage, settings } from '../schema';

/** Typed key/value settings: every read is validated with a Zod schema. */
export function createSettingsRepo(db: DB) {
  return {
    get<T>(key: string, schema: z.ZodType<T>): T | null {
      const row = db.select().from(settings).where(eq(settings.key, key)).get();
      if (!row) return null;
      const parsed = schema.safeParse(row.valueJson);
      return parsed.success ? parsed.data : null;
    },
    set(key: string, value: unknown): void {
      db.insert(settings)
        .values({ key, valueJson: value })
        .onConflictDoUpdate({ target: settings.key, set: { valueJson: value } })
        .run();
    },
    recordUsage(input: {
      task: string;
      provider: string;
      model: string;
      billing: 'api' | 'subscription' | 'local';
      inputTokens: number;
      outputTokens: number;
      costMicros: number;
    }) {
      db.insert(llmUsage).values(input).run();
    },
    /** Model spend (integer micros) recorded since `since` (epoch ms). */
    spentSince(since: number): number {
      const row = db
        .select({ total: sql<number>`coalesce(sum(${llmUsage.costMicros}), 0)` })
        .from(llmUsage)
        .where(gte(llmUsage.at, since))
        .get();
      return Number(row?.total ?? 0);
    },
  };
}
export type SettingsRepo = ReturnType<typeof createSettingsRepo>;
