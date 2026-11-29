import { and, asc, eq } from 'drizzle-orm';
import type { CredentialRepo, SecretRef, StoredCredential } from '@daybreak/core';
import type { DB } from '../open';
import { credentials } from '../schema';

const toCredential = (r: typeof credentials.$inferSelect): StoredCredential => ({
  id: r.id,
  kind: r.kind,
  label: r.label,
  last4: r.last4,
  detail: r.detail,
  addedAt: r.addedAt,
  secretRef: r.secretRef as SecretRef,
  fingerprint: r.fingerprint,
  meta: (r.metaJson ?? {}) as Record<string, string>,
  vendorNumber:
    r.kind === 'asc' ? ((r.metaJson as Record<string, string> | null)?.vendorNumber ?? null) : null,
  reportsBucket:
    r.kind === 'play'
      ? ((r.metaJson as Record<string, string> | null)?.reportsBucket ?? null)
      : null,
});

/** Metadata only. Secret values live in the SecretStore, never in SQLite. */
export function createCredentialRepo(db: DB): CredentialRepo {
  return {
    list: () =>
      db.select().from(credentials).orderBy(asc(credentials.addedAt)).all().map(toCredential),
    get: (id) => {
      const r = db.select().from(credentials).where(eq(credentials.id, id)).get();
      return r ? toCredential(r) : null;
    },
    findByFingerprint: (kind, fingerprint) => {
      const r = db
        .select()
        .from(credentials)
        .where(and(eq(credentials.kind, kind), eq(credentials.fingerprint, fingerprint)))
        .get();
      return r ? toCredential(r) : null;
    },
    save: (c) => {
      const values = {
        id: c.id,
        kind: c.kind,
        label: c.label,
        secretRef: c.secretRef,
        last4: c.last4,
        detail: c.detail,
        fingerprint: c.fingerprint,
        metaJson: c.meta,
        addedAt: c.addedAt ?? Date.now(),
      };
      const row = db
        .insert(credentials)
        .values(values)
        .onConflictDoUpdate({
          target: credentials.id,
          set: {
            label: values.label,
            last4: values.last4,
            detail: values.detail,
            metaJson: values.metaJson,
          },
        })
        .returning()
        .get();
      return toCredential(row);
    },
  };
}
