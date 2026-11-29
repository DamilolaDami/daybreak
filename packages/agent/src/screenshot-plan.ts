import type { Plan } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

export const SHOT_STEP = {
  upload: 'asc.screenshot.upload',
  remove: 'asc.screenshot.delete',
  order: 'asc.screenshot.order',
} as const;

export type ShotTarget =
  | { kind: 'existing'; id: string; fileName: string | null }
  | {
      kind: 'new';
      stagedId: string;
      fileName: string;
      md5: string;
      size: number;
      width: number;
      height: number;
      /** A sentence when the pixel size doesn't match the slot. */
      warning: string | null;
    };

/**
 * Turn "this set should look like this" into steps: delete what's gone,
 * upload what's new, then put everything in order. Deleting is destructive,
 * so each delete needs its own tick before the plan can be approved.
 */
export function buildScreenshotPlan(input: {
  appId: string;
  appName: string;
  versionString: string;
  editable: boolean;
  locale: string;
  localizationId: string;
  displayType: string;
  label: string;
  current: { id: string; fileName: string | null }[];
  next: ShotTarget[];
}): Plan {
  if (!input.editable)
    throw appError(
      'INVALID_INPUT',
      `Screenshots can only change on a version being prepared. Version ${input.versionString} can’t be edited now.`,
    );
  if (input.next.length > 10)
    throw appError('INVALID_INPUT', 'Apple allows at most 10 screenshots per device size.');
  const keep = new Set(input.next.flatMap((t) => (t.kind === 'existing' ? [t.id] : [])));
  for (const id of keep)
    if (!input.current.some((c) => c.id === id))
      throw appError(
        'INVALID_INPUT',
        'A screenshot in this plan is no longer in App Store Connect. Reload and try again.',
      );

  const group = `${input.label} · ${input.locale}`;
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'screenshots',
    title: `Update ${input.label} screenshots for ${input.appName} ${input.versionString}`,
    goal: `Screenshots for ${input.label} (${input.locale})`,
  });
  const name = (n: string | null, i: number) => n ?? `Screenshot ${i + 1}`;

  input.current.forEach((c, i) => {
    if (keep.has(c.id)) return;
    plan.add({
      kind: SHOT_STEP.remove,
      input: { screenshotId: c.id },
      destructive: true,
      change: 'update',
      group,
      title: `Remove ${name(c.fileName, i)}`,
      detail: `Deletes it from ${input.label} in App Store Connect. Keep the original file if you may want it back.`,
    });
  });
  for (const t of input.next) {
    if (t.kind !== 'new') continue;
    plan.add({
      kind: SHOT_STEP.upload,
      input: {
        localizationId: input.localizationId,
        displayType: input.displayType,
        stagedId: t.stagedId,
        fileName: t.fileName,
        md5: t.md5,
      },
      change: 'create',
      group,
      title: `Upload ${t.fileName}`,
      detail: `${t.width}×${t.height}, ${Math.round(t.size / 1024).toLocaleString('en-US')} KB${t.warning ? `. ${t.warning}` : ''}`,
    });
  }
  // New uploads land at the end; only reorder if the result isn't already that.
  const natural = [
    ...input.current.filter((c) => keep.has(c.id)).map((c) => c.id),
    ...input.next.flatMap((t) => (t.kind === 'new' ? [t.stagedId] : [])),
  ];
  const wanted = input.next.map((t) => (t.kind === 'existing' ? t.id : t.stagedId));
  if (wanted.join() !== natural.join()) {
    plan.add({
      kind: SHOT_STEP.order,
      input: {
        localizationId: input.localizationId,
        displayType: input.displayType,
        order: input.next.map((t) => (t.kind === 'existing' ? { id: t.id } : { md5: t.md5 })),
      },
      change: 'update',
      group,
      title: 'Put screenshots in this order',
      detail: input.next
        .map((t, i) => `${i + 1}. ${t.kind === 'new' ? t.fileName : name(t.fileName, i)}`)
        .join(' · '),
    });
  }
  const built = plan.finalize();
  if (built.steps.length === 0) throw appError('INVALID_INPUT', 'Nothing to change.');
  return built;
}
