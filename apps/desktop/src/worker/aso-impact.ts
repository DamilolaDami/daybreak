import type { AsoImpact } from '@daybreak/contracts';
import { changeImpact, IMPACT_WINDOW, isoDay } from '@daybreak/core';
import { readFunnel, trackedKeywords, type AsoDeps } from './aso-sync';
import { appliedChanges } from './weekly-recap';

const DAY = 86_400_000;
/** How far back a change can be and still get a readout. */
const LOOKBACK = 90;

type Deps = Pick<AsoDeps, 'apps' | 'aso' | 'settings' | 'now'> &
  Parameters<typeof appliedChanges>[2];

/** Did it work? Each recent listing or release change against the funnel and ranks around it. */
export function readImpact(appId: string, deps: Deps): AsoImpact {
  const now = deps.now?.() ?? Date.now();
  const { setup } = readFunnel(appId, 7, deps);
  const tracked = trackedKeywords(deps.settings, appId);
  const from = isoDay(now - (LOOKBACK + IMPACT_WINDOW) * DAY);
  const today = isoDay(now);
  return changeImpact({
    changes: appliedChanges(appId, LOOKBACK, deps),
    funnel: deps.aso.funnel(appId, from, today),
    ranks: deps.aso.ranks(appId, from),
    country: tracked.country,
    keywords: tracked.keywords,
    setup,
    today,
  });
}
