import { useId, useState, type DragEvent } from 'react';
import { screenshotSizeProblem, type App, type ScreenshotSet } from '@daybreak/contracts';
import { Button, Dialog, IconButton, cn } from '@daybreak/ui';
import { ArrowLeftIcon, CloseIcon, PlusIcon, RefreshIcon } from '../../icons';
import { cachedImage } from '../../lib/images';
import { useApps, usePickScreenshots, useProposeScreenshots, useScreenshots } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { Segmented } from '../app/Segmented';
import { Select } from '../settings/parts';
import { addFiles, changes, fromStore, MAX_SHOTS, move, toOrder, type DraftShot } from './draft';

/** Slots people most often add; Apple scales these down for smaller devices. */
const COMMON: { displayType: string; label: string }[] = [
  { displayType: 'APP_IPHONE_67', label: 'iPhone 6.9″' },
  { displayType: 'APP_IPHONE_65', label: 'iPhone 6.5″' },
  { displayType: 'APP_IPAD_PRO_3GEN_129', label: 'iPad 13″' },
];

/**
 * The screenshot manager, opened from the Preview section of an app's App
 * Store page: per device size and language, add, remove and reorder, then
 * review the result as a plan.
 */
export function ScreenshotsDialog() {
  const { screenshotsAppId, closeScreenshots } = useUi();
  const app = (useApps().data ?? []).find((a) => a.id === screenshotsAppId) ?? null;
  const titleId = useId();
  return (
    <Dialog
      open={app !== null}
      onClose={closeScreenshots}
      labelledBy={titleId}
      className="flex max-h-[min(680px,calc(100vh-96px))] w-[min(1000px,calc(100vw-48px))] flex-col overflow-hidden"
    >
      {app && (
        <div data-autofocus className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
          <ScreenshotManager key={app.id} app={app} titleId={titleId} onClose={closeScreenshots} />
        </div>
      )}
    </Dialog>
  );
}

function ScreenshotManager({
  app,
  titleId,
  onClose,
}: {
  app: App;
  titleId: string;
  onClose: () => void;
}) {
  const [locale, setLocale] = useState<string | null>(null);
  const [which, setWhich] = useState<'next' | 'live'>('next');
  const q = useScreenshots(app.id, which, locale);
  const v = q.data;
  const [picked, setPicked] = useState<string | null>(null);

  const extra = COMMON.filter((c) => !v?.sets.some((s) => s.displayType === c.displayType));
  const sets: ScreenshotSet[] = [
    ...(v?.sets ?? []),
    ...(v?.version?.editable
      ? extra.map((c) => ({
          id: `new:${c.displayType}`,
          displayType: c.displayType,
          label: c.label,
          shots: [],
        }))
      : []),
  ];
  const current =
    sets.find((s) => s.displayType === picked) ?? sets.find((s) => s.shots.length) ?? sets[0];

  return (
    <div className="flex w-full flex-col gap-5 px-7 pt-6 pb-8">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-[20px] leading-tight font-bold tracking-[-0.02em]">
            {app.name} screenshots
          </h2>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            {v?.version
              ? `Version ${v.version.versionString} · ${v.version.state.replaceAll('_', ' ').toLowerCase()}`
              : 'Your App Store screenshots, per device size and language'}
          </p>
        </div>
        <Segmented
          label="Version"
          value={which}
          onChange={setWhich}
          options={[
            { id: 'next', label: 'Next version' },
            { id: 'live', label: 'Live' },
          ]}
        />
        {v && v.localizations.length > 0 && (
          <Select
            label="Language"
            value={v.locale ?? ''}
            options={v.localizations.map((l) => ({ value: l.locale, label: l.locale }))}
            onChange={setLocale}
          />
        )}
        <IconButton
          label="Reload from App Store Connect"
          tipAlign="end"
          onClick={() => void q.refetch()}
        >
          <RefreshIcon />
        </IconButton>
        <IconButton label="Close screenshots" tipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>

      {q.isError ? (
        <Notice tone="danger" text={q.error.message} />
      ) : !v ? (
        <div
          aria-busy="true"
          aria-label="Loading screenshots"
          className="h-[420px] animate-pulse rounded-2xl bg-fg/[0.05] motion-reduce:animate-none"
        />
      ) : !v.version ? (
        <Notice
          text={
            which === 'next'
              ? 'There’s no version being prepared. Create one in App Store Connect, or ask the agent to prepare a release, then add screenshots here.'
              : 'This app has no version on the App Store yet.'
          }
        />
      ) : (
        <>
          {!v.version.editable && (
            <Notice text="Screenshots on this version can’t change. Switch to the next version to edit them." />
          )}
          {sets.length > 1 && current && (
            <Segmented
              label="Device size"
              value={current.displayType}
              onChange={setPicked}
              options={sets.map((s) => ({
                id: s.displayType,
                label: `${s.label}${s.shots.length ? ` (${s.shots.length})` : ''}`,
              }))}
            />
          )}
          {current && v.locale && (
            <SetEditor
              // Fresh draft whenever the set in App Store Connect changes.
              key={`${v.locale}:${current.displayType}:${current.shots.map((s) => s.id).join()}`}
              appId={app.id}
              locale={v.locale}
              set={current}
              editable={v.version.editable}
            />
          )}
        </>
      )}
    </div>
  );
}

function SetEditor({
  appId,
  locale,
  set,
  editable,
}: {
  appId: string;
  locale: string;
  set: ScreenshotSet;
  editable: boolean;
}) {
  const [list, setList] = useState<DraftShot[]>(() => fromStore(set.shots));
  const [note, setNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const pick = usePickScreenshots();
  const propose = useProposeScreenshots();
  const openPlan = useUi((s) => s.openPlan);
  const diff = changes(set.shots, list);

  const add = () =>
    pick.mutate(undefined, {
      onSuccess: ({ files, skipped }) => {
        const r = addFiles(list, files);
        setList(r.list);
        const msgs = [
          ...skipped,
          ...(r.dropped ? [`${r.dropped} left out: ${MAX_SHOTS} is the most per device size`] : []),
        ];
        setNote(msgs.length ? msgs.join('. ') : null);
      },
    });
  const onDrop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (dragging !== null) setList((l) => move(l, dragging, to));
    setDragging(null);
  };

  return (
    <section aria-label={`${set.label} screenshots, ${locale}`} className="card px-6 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-[12.5px] text-fg-muted">
          {editable
            ? `${list.length} of ${MAX_SHOTS}. The first three show in search results. Drag to reorder, or use the arrows.`
            : `${list.length} screenshots`}
        </p>
        {editable && (
          <Button
            variant="secondary"
            size="sm"
            loading={pick.isPending}
            onClick={add}
            {...(list.length >= MAX_SHOTS
              ? { disabledReason: `${MAX_SHOTS} is the most per device size` }
              : {})}
          >
            <span aria-hidden="true" className="[&>svg]:size-3.5">
              <PlusIcon />
            </span>
            Add screenshots
          </Button>
        )}
      </div>
      {(note || pick.isError) && (
        <p role="status" className="mt-2 text-[12.5px] text-fg-muted">
          {pick.isError ? pick.error.message : note}
        </p>
      )}

      {list.length === 0 ? (
        <p className="py-16 text-center text-[13px] text-fg-muted">
          No screenshots for {set.label} yet
          {editable ? '. Add PNG or JPEG exports from your design tool.' : '.'}
        </p>
      ) : (
        <ol className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
          {list.map((d, i) => {
            const warn =
              d.kind === 'new' ? screenshotSizeProblem(set.displayType, d.width, d.height) : null;
            const name = d.kind === 'new' ? d.fileName : (d.fileName ?? `Screenshot ${i + 1}`);
            return (
              <li
                key={d.key}
                draggable={editable}
                onDragStart={() => setDragging(i)}
                onDragOver={(e) => editable && e.preventDefault()}
                onDrop={(e) => onDrop(e, i)}
                onDragEnd={() => setDragging(null)}
                className={cn('flex flex-col gap-2', dragging === i && 'opacity-50')}
              >
                <div className="relative overflow-hidden rounded-xl border border-border bg-fg/[0.03]">
                  {(d.kind === 'new' ? d.previewUrl : d.url) ? (
                    <img
                      src={d.kind === 'new' ? d.previewUrl : cachedImage(d.url ?? '')}
                      alt={`${i + 1}: ${name}`}
                      className="aspect-[9/19.5] w-full object-cover"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex aspect-[9/19.5] items-center justify-center text-[12px] text-fg-muted">
                      Processing…
                    </div>
                  )}
                  <span className="absolute top-1.5 left-1.5 rounded-md bg-black/60 px-1.5 text-[11px] font-semibold text-white tabular-nums">
                    {i + 1}
                  </span>
                </div>
                <p className="truncate text-[12px]">
                  {d.kind === 'new' && (
                    <span
                      className="mr-1 inline-block size-1.5 rounded-full bg-accent align-middle"
                      aria-hidden="true"
                    />
                  )}
                  {d.kind === 'new' && <span className="sr-only">New: </span>}
                  {name}
                </p>
                {warn && <p className="text-[11.5px] leading-4 text-danger">{warn}</p>}
                {editable && (
                  <div className="flex items-center gap-0.5">
                    <IconButton
                      label={`Move ${name} earlier`}
                      size="sm"
                      disabledReason={i === 0 ? 'Already first' : undefined}
                      onClick={() => setList((l) => move(l, i, i - 1))}
                    >
                      <ArrowLeftIcon />
                    </IconButton>
                    <IconButton
                      label={`Move ${name} later`}
                      size="sm"
                      disabledReason={i === list.length - 1 ? 'Already last' : undefined}
                      onClick={() => setList((l) => move(l, i, i + 1))}
                    >
                      <span className="inline-flex rotate-180 [&>svg]:size-4">
                        <ArrowLeftIcon />
                      </span>
                    </IconButton>
                    <IconButton
                      label={`Remove ${name}`}
                      size="sm"
                      tipAlign="end"
                      className="ml-auto"
                      onClick={() => setList((l) => l.filter((x) => x.key !== d.key))}
                    >
                      <CloseIcon />
                    </IconButton>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {editable && diff.any && (
        <div
          role="region"
          aria-label="Unsaved screenshot changes"
          className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4"
        >
          <p className="min-w-0 flex-1 text-[13px]">
            <span className="font-medium">{diff.summary}.</span>{' '}
            <span className="text-fg-muted">
              Nothing changes in App Store Connect until you approve the plan.
            </span>
          </p>
          <Button variant="ghost" size="sm" onClick={() => setList(fromStore(set.shots))}>
            Discard changes
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={propose.isPending}
            onClick={() =>
              propose.mutate(
                { appId, locale, displayType: set.displayType, order: toOrder(list) },
                { onSuccess: (p) => openPlan(p.id) },
              )
            }
          >
            Review plan
          </Button>
          {propose.isError && (
            <p role="alert" className="w-full text-[12.5px] text-danger">
              {propose.error.message}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Notice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'danger' }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'card flex items-start gap-3 px-5 py-4 text-[13px]',
        tone === 'danger' && 'bg-danger/[0.05]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-1.5 size-2 shrink-0 rounded-full',
          tone === 'danger' ? 'bg-danger' : 'bg-fg/30',
        )}
      />
      <p className="text-fg-muted">{text}</p>
    </div>
  );
}
