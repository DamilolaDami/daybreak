import type {
  ReviewPhase,
  StoreRejection,
  StoreStatusRead,
  StoreStatusSnapshot,
  StoreTransition,
} from '@daybreak/contracts';

/** Apple's appStoreState values, grouped into what the user cares about. */
const PHASES: Record<string, ReviewPhase> = {
  WAITING_FOR_REVIEW: 'waiting',
  IN_REVIEW: 'in_review',
  PENDING_DEVELOPER_RELEASE: 'approved',
  PENDING_APPLE_RELEASE: 'approved',
  PROCESSING_FOR_APP_STORE: 'approved',
  ACCEPTED: 'approved',
  READY_FOR_SALE: 'live',
  READY_FOR_DISTRIBUTION: 'live',
  REJECTED: 'rejected',
  METADATA_REJECTED: 'rejected',
  INVALID_BINARY: 'rejected',
};

export const reviewPhase = (state: string): ReviewPhase | null => PHASES[state] ?? null;

/** Phases that get a notification. Waiting for review is what the user just did. */
const ANNOUNCE = new Set<ReviewPhase>(['in_review', 'approved', 'rejected', 'live']);

/**
 * Compare a fresh read with the last snapshot. The first read of an app only
 * sets the baseline, so connecting an app never fires a burst of old news.
 */
export function diffStoreStatus(
  appId: string,
  prev: StoreStatusSnapshot | null,
  next: StoreStatusRead,
  now: number,
): { snapshot: StoreStatusSnapshot; transitions: StoreTransition[] } {
  const transitions: StoreTransition[] = [];
  const versions = next.versions.map((v) => {
    const before = prev?.versions.find((p) => p.id === v.id);
    return { ...v, since: before && before.state === v.state ? before.since : now };
  });

  if (prev) {
    for (const b of next.builds) {
      if (b.processingState !== 'VALID') continue;
      const before = prev.builds.find((p) => p.id === b.id);
      // Processed since the last look: either we saw it processing, or it
      // was uploaded after the last check and is already done.
      const fresh = before
        ? before.processingState === 'PROCESSING'
        : b.uploadedAt !== null && b.uploadedAt >= prev.checkedAt;
      if (fresh)
        transitions.push({
          kind: 'build_processed',
          appId,
          buildId: b.id,
          version: b.version,
          buildNumber: b.buildNumber,
        });
    }
    for (const v of next.versions) {
      const to = reviewPhase(v.state);
      if (!to || !ANNOUNCE.has(to)) continue;
      const before = prev.versions.find((p) => p.id === v.id);
      const from = before ? reviewPhase(before.state) : null;
      if (before?.state === v.state || from === to) continue;
      // A version that shows up already live is an old one, not news.
      if (!before && to === 'live') continue;
      // "Approved" was announced already; going live after it is quiet.
      if (to === 'live' && from === 'approved') continue;
      transitions.push({
        kind: 'review',
        appId,
        versionId: v.id,
        versionString: v.versionString,
        from,
        to,
      });
    }
  }

  return {
    snapshot: {
      appId,
      checkedAt: now,
      builds: next.builds,
      versions,
      drafted: prev?.drafted ?? [],
    },
    transitions,
  };
}

/** Versions sitting in a rejected state right now, newest first. */
export function rejectionsOf(snapshots: StoreStatusSnapshot[]): StoreRejection[] {
  return snapshots
    .flatMap((s) =>
      s.versions
        .filter((v) => reviewPhase(v.state) === 'rejected')
        .map((v) => ({
          appId: s.appId,
          versionId: v.id,
          versionString: v.versionString,
          state: v.state,
          since: v.since,
        })),
    )
    .sort((a, b) => b.since - a.since);
}
