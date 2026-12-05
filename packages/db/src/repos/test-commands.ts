import { eq } from 'drizzle-orm';
import { TestCommandSchema, type TestCommand } from '@daybreak/contracts';
import type { DB } from '../open';
import { appTestCommands } from '../schema';

/** Each app's test command. The worker is the only writer; the user sets it. */
export function createTestCommandRepo(db: DB, clock: { now(): number } = { now: Date.now }) {
  return {
    get(appId: string): TestCommand | null {
      const r = db.select().from(appTestCommands).where(eq(appTestCommands.appId, appId)).get();
      if (!r) return null;
      // A row that no longer validates is treated as unset rather than run.
      const parsed = TestCommandSchema.safeParse({
        argv: r.argvJson,
        cwd: r.cwd,
        timeoutMinutes: r.timeoutMinutes,
      });
      return parsed.success ? parsed.data : null;
    },
    set(appId: string, command: TestCommand | null): TestCommand | null {
      if (!command) {
        db.delete(appTestCommands).where(eq(appTestCommands.appId, appId)).run();
        return null;
      }
      const c = TestCommandSchema.parse(command);
      const row = { argvJson: c.argv, cwd: c.cwd, timeoutMinutes: c.timeoutMinutes, updatedAt: clock.now() };
      db.insert(appTestCommands)
        .values({ appId, ...row })
        .onConflictDoUpdate({ target: appTestCommands.appId, set: row })
        .run();
      return c;
    },
  };
}
export type TestCommandRepo = ReturnType<typeof createTestCommandRepo>;
