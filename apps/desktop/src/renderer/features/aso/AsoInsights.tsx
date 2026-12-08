import { useMutation } from '@tanstack/react-query';
import type { App, Experiment, KeywordIdea, ListingAudit } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { PlusIcon } from '../../icons';
import { call, useAsoInsights, useAsoKeywords, useSetKeywords } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { Panel } from './parts';

/** Listing check and keyword ideas for one app. */
export function AsoInsights({ app }: { app: App }) {
  const q = useAsoInsights(app.id);
  const i = q.data;
  if (q.isError)
    return (
      <p role="alert" className="text-[13px] text-danger">
        Couldn’t check the listing: {q.error.message}
      </p>
    );
  if (!i)
    return (
      <div
        aria-busy="true"
        aria-label="Checking the listing"
        className="h-[260px] animate-pulse rounded-[22px] bg-fg/[0.05] motion-reduce:animate-none"
      />
    );
  // Starter terms live in the empty rank board, not here.
  const ideas = i.ideas.filter((x) => x.source !== 'starter');
  return (
    <>
      {i.notes.length > 0 && (
        <p role="status" className="text-[12.5px] text-fg-muted">
          {i.notes.join(' ')}
        </p>
      )}
      <div className="grid gap-6 @4xl:grid-cols-2">
        {i.audit && <ListingCheck app={app} audit={i.audit} />}
        {ideas.length > 0 && <Ideas app={app} ideas={ideas} />}
      </div>
    </>
  );
}

const FIELDS: { key: keyof ListingAudit['usage']; label: string; max: number }[] = [
  { key: 'name', label: 'Name', max: 30 },
  { key: 'subtitle', label: 'Subtitle', max: 30 },
  { key: 'keywords', label: 'Keywords', max: 100 },
];

/**
 * The three indexed fields as gauges, then the keyword field itself with
 * wasted words struck through, so the problem is visible, not described.
 */
function ListingCheck({ app, audit }: { app: App; audit: ListingAudit }) {
  const openPlan = useUi((s) => s.openPlan);
  const apply = useMutation({
    mutationFn: (keywords: string) =>
      call('listing.propose', {
        appId: app.id,
        version: 'next',
        changes: { keywords },
        goal: 'Stop wasting keyword characters',
      }),
    onSuccess: (p) => openPlan(p.id),
  });
  // The keyword waste is drawn in the field itself, so it isn't listed again.
  const notes = audit.findings.filter(
    (f) => f.severity !== 'ok' && !['keywords-repeat-title', 'keywords-duplicates'].includes(f.id),
  );
  const wasted = audit.terms.filter((t) => t.waste).length;

  return (
    <Panel
      labelledBy="aso-check"
      level={4}
      title="Check your listing"
      hint={`App Store search reads only these three fields; your description doesn’t count. ${audit.version === 'next' ? 'Showing the version you’re preparing, which goes live with your next release.' : 'Showing the live version.'} Fix what’s marked in red first.`}
    >
      <dl className="mt-4 grid grid-cols-3 gap-4">
        {FIELDS.map((f) => {
          const used = audit.usage[f.key];
          const full = used / f.max;
          return (
            <div key={f.key}>
              <dt className="text-[12px] text-fg-muted">{f.label}</dt>
              <dd className="mt-0.5 text-[18px] font-bold tabular-nums">
                {used}
                <span className="text-[12px] font-medium text-fg-muted">/{f.max}</span>
              </dd>
              <dd
                aria-hidden="true"
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg/[0.07]"
              >
                <span
                  className={cn(
                    'block h-full rounded-full',
                    full >= 0.85 ? 'bg-success' : 'bg-accent',
                  )}
                  style={{ width: `${Math.min(100, full * 100)}%` }}
                />
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-2 text-[12px] text-fg-muted">
        Characters used, out of Apple’s limit for each field.
      </p>

      {audit.terms.length > 0 && (
        <div className="mt-5">
          <p className="text-[12px] font-semibold text-fg-muted">
            Your keyword field{' '}
            <span className="font-normal">(hidden from people; only search reads it)</span>
          </p>
          <p className="mt-1.5 rounded-xl border border-border bg-surface-1/70 px-3.5 py-3 font-mono text-[12.5px] leading-6">
            {audit.terms.map((t, i) => (
              <span key={`${t.term}-${i}`}>
                {t.waste ? (
                  <del className="text-danger decoration-danger/70">
                    <span className="sr-only">
                      {t.waste === 'in_name'
                        ? 'Wasted, already in the name or subtitle: '
                        : 'Wasted, repeated: '}
                    </span>
                    {t.term}
                  </del>
                ) : (
                  t.term
                )}
                {i < audit.terms.length - 1 && (
                  <>
                    <span className="text-fg-muted">,</span>
                    <wbr />
                  </>
                )}
              </span>
            ))}
          </p>
          {wasted > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 text-[12.5px] text-fg-muted">
                <span className="font-medium text-danger">Struck through</span>: already in your
                name or subtitle, or repeated. Removing them frees characters for new terms.
              </p>
              {audit.cleanedKeywords !== null && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={apply.isPending}
                  onClick={() => apply.mutate(audit.cleanedKeywords ?? '')}
                  {...(audit.canApply
                    ? {}
                    : { disabledReason: 'Keywords can change only on a version being prepared' })}
                >
                  Clean up keywords
                </Button>
              )}
            </div>
          )}
          {apply.isError && (
            <p role="alert" className="mt-2 text-[12.5px] text-danger">
              {apply.error.message}
            </p>
          )}
        </div>
      )}

      {notes.length > 0 ? (
        <ul className="mt-5 flex flex-col gap-2.5 border-t border-border pt-4">
          {notes.map((f) => (
            <li key={f.id} className="flex gap-2.5 text-[13px]">
              <span
                aria-hidden="true"
                className={cn(
                  'mt-1.5 size-2 shrink-0 rounded-full',
                  f.severity === 'fix' ? 'bg-danger' : 'bg-accent',
                )}
              />
              <p className="min-w-0">
                <span className="sr-only">
                  {f.severity === 'fix' ? 'Fix: ' : 'Could improve: '}
                </span>
                <span className="font-medium">{f.title}.</span>{' '}
                <span className="text-fg-muted">{f.detail}</span>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        wasted === 0 && (
          <p className="mt-5 flex items-center gap-2 text-[13px]">
            <span aria-hidden="true" className="size-2 rounded-full bg-success" />
            Nothing wasted: every character search reads is earning its place.
          </p>
        )
      )}
    </Panel>
  );
}

const GROUPS: { source: KeywordIdea['source']; title: string; hint: string }[] = [
  {
    source: 'near_miss',
    title: 'Almost there',
    hint: 'You rank 11–30. Moving these into the name or subtitle can lift them onto the first screen.',
  },
  {
    source: 'competitors',
    title: 'Competitors use these',
    hint: 'Words in the names of apps ranking above you.',
  },
  {
    source: 'reviews',
    title: 'Your customers say',
    hint: 'How people describe the app in reviews.',
  },
];

/** Ideas grouped by where they come from; why each one is in its tooltip. */
function Ideas({ app, ideas }: { app: App; ideas: KeywordIdea[] }) {
  const k = useAsoKeywords(app.id).data;
  const save = useSetKeywords();
  const tracked = k?.keywords.map((x) => x.keyword) ?? [];
  const room = 25 - tracked.length;
  const track = (terms: string[]) =>
    k &&
    save.mutate({
      appId: app.id,
      country: k.country,
      keywords: [...tracked, ...terms].slice(0, 25),
    });

  return (
    <Panel
      labelledBy="aso-ideas"
      level={4}
      title="Search terms to try"
      hint="Tracking a term only checks your rank for it every day; your listing doesn’t change. Track first, then put the ones that look promising in your listing."
    >
      <div className="mt-4 flex flex-col gap-5">
        {GROUPS.map((g) => {
          const list = ideas.filter((i) => i.source === g.source && !tracked.includes(i.term));
          if (list.length === 0) return null;
          return (
            <section key={g.source} aria-label={g.title}>
              <div className="flex items-baseline gap-3">
                <h4 className="min-w-0 flex-1 text-[13px] font-semibold">{g.title}</h4>
                {list.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[12px] text-accent"
                    onClick={() => track(list.map((i) => i.term))}
                    {...(room < list.length
                      ? { disabledReason: `Only ${Math.max(0, room)} more can be tracked` }
                      : {})}
                  >
                    Track all {list.length}
                  </Button>
                )}
              </div>
              <p className="text-[12px] text-fg-muted">{g.hint}</p>
              <ul className="mt-2 grid gap-1 @xl:grid-cols-2">
                {list.map((i) => (
                  <li
                    key={i.term}
                    className="flex items-center gap-1 rounded-lg py-0.5 pr-1 pl-2.5 hover:bg-fg/[0.04]"
                  >
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                      {i.term}
                    </span>
                    {i.rank !== null && (
                      <span className="text-[12px] text-fg-muted tabular-nums">#{i.rank}</span>
                    )}
                    <IconButton
                      label={`Track “${i.term}”`}
                      hint={i.why}
                      size="sm"
                      tipAlign="end"
                      onClick={() => track([i.term])}
                      {...(room <= 0
                        ? { disabledReason: 'You’re tracking 25, the most at once' }
                        : {})}
                    >
                      <PlusIcon />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

const STATE: Record<string, [string, string]> = {
  PREPARE_FOR_SUBMISSION: ['Draft', 'bg-fg/30'],
  READY_FOR_REVIEW: ['Ready for review', 'bg-fg/30'],
  WAITING_FOR_REVIEW: ['Waiting for review', 'bg-accent'],
  IN_REVIEW: ['In review', 'bg-accent'],
  ACCEPTED: ['Accepted', 'bg-accent'],
  APPROVED: ['Running', 'bg-success'],
  REJECTED: ['Rejected', 'bg-danger'],
  COMPLETED: ['Finished', 'bg-fg/40'],
  STOPPED: ['Stopped', 'bg-fg/40'],
};
const day = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Product page tests, shown with the other changes near the end of the page. */
export function ProductPageTests({ app }: { app: App }) {
  const list = useAsoInsights(app.id).data?.experiments ?? [];
  return list.length > 0 ? <Tests list={list} /> : null;
}

function Tests({ list }: { list: Experiment[] }) {
  return (
    <Panel
      labelledBy="aso-tests"
      level={4}
      title="Product page tests"
      hint="A/B tests of your App Store page, run in App Store Connect. Apple shows results only there; each test’s start and end is marked on the chart above."
    >
      <ul className="mt-4 grid gap-3 @xl:grid-cols-2">
        {list.map((e) => {
          const [label, dot] = STATE[e.state] ?? [
            e.state.replaceAll('_', ' ').toLowerCase(),
            'bg-fg/30',
          ];
          return (
            <li key={e.id} className="rounded-xl border border-border px-4 py-3">
              <p className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                  {e.name}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-fg-muted">
                  <span aria-hidden="true" className={cn('size-1.5 rounded-full', dot)} />
                  {label}
                </span>
              </p>
              <p className="mt-1 text-[12px] text-fg-muted tabular-nums">
                {e.treatments.length ? e.treatments.join(', ') : 'No variants yet'}
                {e.trafficProportion !== null ? ` · ${e.trafficProportion}% of visitors` : ''}
              </p>
              {e.startDate && (
                <p className="text-[12px] text-fg-muted tabular-nums">
                  {day(e.startDate)} – {e.endDate ? day(e.endDate) : 'now'}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
