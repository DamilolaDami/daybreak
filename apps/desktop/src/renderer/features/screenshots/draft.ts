import type { ScreenshotOrder, Shot, StagedShot } from '@daybreak/contracts';

export const MAX_SHOTS = 10;

/** One tile in the editor: a screenshot already on App Store Connect, or a picked file. */
export type DraftShot =
  | { kind: 'existing'; key: string; id: string; fileName: string | null; url: string | null }
  | ({ kind: 'new'; key: string } & StagedShot);

export const fromStore = (shots: Shot[]): DraftShot[] =>
  shots.map((s) => ({ kind: 'existing', key: s.id, id: s.id, fileName: s.fileName, url: s.url }));

export function move(list: DraftShot[], from: number, to: number): DraftShot[] {
  if (from === to || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item) next.splice(to, 0, item);
  return next;
}

/** Add picked files at the end, skipping duplicates, up to Apple's limit. */
export function addFiles(
  list: DraftShot[],
  files: StagedShot[],
): { list: DraftShot[]; dropped: number } {
  const have = new Set(list.flatMap((d) => (d.kind === 'new' ? [d.stagedId] : [])));
  const fresh: StagedShot[] = [];
  for (const f of files) {
    if (have.has(f.stagedId)) continue;
    have.add(f.stagedId);
    fresh.push(f);
  }
  const room = Math.max(0, MAX_SHOTS - list.length);
  return {
    list: [
      ...list,
      ...fresh.slice(0, room).map((f) => ({ kind: 'new' as const, key: f.stagedId, ...f })),
    ],
    dropped: Math.max(0, fresh.length - room),
  };
}

export const toOrder = (list: DraftShot[]): ScreenshotOrder =>
  list.map((d) => (d.kind === 'existing' ? { id: d.id } : { stagedId: d.stagedId }));

/** What the draft changes compared with App Store Connect, in words. */
export function changes(current: Shot[], list: DraftShot[]) {
  const kept = list.flatMap((d) => (d.kind === 'existing' ? [d.id] : []));
  const added = list.filter((d) => d.kind === 'new').length;
  const removed = current.filter((s) => !kept.includes(s.id)).length;
  const natural = [
    ...current.map((s) => s.id).filter((id) => kept.includes(id)),
    ...list.flatMap((d) => (d.kind === 'new' ? [d.key] : [])),
  ];
  const reordered = list.map((d) => d.key).join() !== natural.join();
  const parts = [
    added ? `${added} new` : null,
    removed ? `${removed} to remove` : null,
    reordered ? 'new order' : null,
  ].filter((p): p is string => p !== null);
  return { added, removed, reordered, any: parts.length > 0, summary: parts.join(' · ') };
}
