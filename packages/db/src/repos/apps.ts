import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { App } from '@daybreak/contracts';
import type { AppRepo } from '@daybreak/core';
import type { DB } from '../open';
import { apps } from '../schema';

const toApp = (r: typeof apps.$inferSelect): App => ({
  id: r.id,
  name: r.name,
  bundleId: r.bundleId,
  packageName: r.packageName,
  ascAppId: r.ascAppId,
  ascCredentialId: r.ascCredentialId,
  playCredentialId: r.playCredentialId,
  repoPath: r.repoPath,
  createdAt: r.createdAt,
});

export function createAppRepo(db: DB): AppRepo {
  return {
    list: () => db.select().from(apps).orderBy(asc(apps.name)).all().map(toApp),
    get: (id) => {
      const r = db.select().from(apps).where(eq(apps.id, id)).get();
      return r ? toApp(r) : null;
    },
    create: (input) => {
      const row = db
        .insert(apps)
        .values({ id: randomUUID(), createdAt: Date.now(), ...input })
        .returning()
        .get();
      return toApp(row);
    },
    setRepoPath: (id, repoPath) => {
      const row = db.update(apps).set({ repoPath }).where(eq(apps.id, id)).returning().get();
      return row ? toApp(row) : null;
    },
  };
}
