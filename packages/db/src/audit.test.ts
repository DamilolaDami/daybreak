import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditLog } from './schema';
import { openDatabase } from './open';
import { createAuditReader } from './repos/audit';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';
const S = '00000000-0000-4000-8000-0000000000ff';

describe('audit reader', () => {
  it('groups applied steps back into plans per app, and counts replies', async () => {
    const { db } = await openDatabase(join(await mkdtemp(join(tmpdir(), 'audit-')), 'd.sqlite'));
    const row = (at: number, action: string, appId: string, planId: string) =>
      db
        .insert(auditLog)
        .values({ at, actor: 'user', action, target: `${appId}/${planId}/${S}` })
        .run();
    row(100, 'plan.step.asc.listing.update', A, P1);
    row(150, 'plan.step.asc.listing.update', A, P1);
    row(160, 'plan.step.asc.listing.update.failed', A, P1);
    row(200, 'plan.step.store.review.reply', B, P2);
    row(210, 'plan.step.store.review.reply', B, P2);
    row(10, 'plan.step.asc.listing.update', A, P2);

    const audit = createAuditReader(db);
    expect(audit.appliedPlans({ appId: A, since: 50 })).toEqual([
      { appId: A, planId: P1, at: 150, steps: 2 },
    ]);
    expect(audit.appliedPlans({ since: 0 }).map((p) => p.planId)).toEqual([P2, P1]);
    expect(audit.countByApp('store.review.reply', 0)).toEqual([{ appId: B, count: 2 }]);
  });
});
