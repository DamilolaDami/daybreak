import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { AppCommandSchema, type AppCommand, type AppCommandDraft } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { DB } from '../open';
import { appCommands } from '../schema';

const MAX_PER_APP = 40;

/** Each app's command list (ADR 0022). The worker writes; only the user's settings call it. */
export function createAppCommandRepo(db: DB, clock: { now(): number } = { now: Date.now }) {
  const toCommand = (r: typeof appCommands.$inferSelect): AppCommand | null => {
    // A row that no longer validates is dropped from the list rather than run.
    const parsed = AppCommandSchema.safeParse({
      id: r.id,
      appId: r.appId,
      label: r.label,
      argv: r.argvJson,
      cwd: r.cwd,
      timeoutMinutes: r.timeoutMinutes,
      mode: r.mode,
      env: r.envJson,
      updatedAt: r.updatedAt,
    });
    return parsed.success ? parsed.data : null;
  };
  const list = (appId: string): AppCommand[] =>
    db
      .select()
      .from(appCommands)
      .where(eq(appCommands.appId, appId))
      .orderBy(asc(appCommands.label))
      .all()
      .map(toCommand)
      .filter((c): c is AppCommand => c !== null);

  return {
    list,
    get(appId: string, id: string): AppCommand | null {
      const r = db
        .select()
        .from(appCommands)
        .where(and(eq(appCommands.appId, appId), eq(appCommands.id, id)))
        .get();
      return r ? toCommand(r) : null;
    },
    save(appId: string, id: string | null, draft: AppCommandDraft): AppCommand {
      const row = {
        label: draft.label,
        argvJson: draft.argv,
        cwd: draft.cwd,
        timeoutMinutes: draft.timeoutMinutes,
        mode: draft.mode,
        envJson: draft.env,
        updatedAt: clock.now(),
      };
      if (id) {
        const changed = db
          .update(appCommands)
          .set(row)
          .where(and(eq(appCommands.appId, appId), eq(appCommands.id, id)))
          .run();
        if (changed.changes === 0) throw appError('NOT_FOUND', 'That command was removed.');
        return AppCommandSchema.parse({ ...draft, id, appId, updatedAt: row.updatedAt });
      }
      if (list(appId).length >= MAX_PER_APP)
        throw appError('INVALID_INPUT', `An app can have up to ${MAX_PER_APP} commands.`);
      const newId = randomUUID();
      db.insert(appCommands)
        .values({ id: newId, appId, ...row })
        .run();
      return AppCommandSchema.parse({ ...draft, id: newId, appId, updatedAt: row.updatedAt });
    },
    remove(appId: string, id: string) {
      db.delete(appCommands)
        .where(and(eq(appCommands.appId, appId), eq(appCommands.id, id)))
        .run();
    },
  };
}
export type AppCommandRepo = ReturnType<typeof createAppCommandRepo>;
