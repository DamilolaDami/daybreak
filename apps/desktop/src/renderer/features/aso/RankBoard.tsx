import { useId, useState, type FormEvent } from 'react';
import type { App, AsoKeywords, KeywordRank } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { ChevronIcon, CloseIcon, PlusIcon } from '../../icons';
import { useAsoInsights, useAsoKeywords, useSetKeywords } from '../../lib/ipc';
import { Select } from '../settings/parts';
import { compact, Panel, ZONES, zoneOf } from './parts';

const STOREFRONTS = [
  ['us', 'United States'],
  ['gb', 'United Kingdom'],
  ['ca', 'Canada'],
  ['au', 'Australia'],
  ['de', 'Germany'],
  ['fr', 'France'],
  ['es', 'Spain'],
  ['it', 'Italy'],
  ['nl', 'Netherlands'],
  ['br', 'Brazil'],
  ['mx', 'Mexico'],
  ['in', 'India'],
  ['jp', 'Japan'],
  ['kr', 'South Korea'],
  ['ng', 'Nigeria'],
  ['za', 'South Africa'],
].map(([value, label]) => ({ value: value as string, label: label as string }));

/**
 * Tracked search terms grouped by where they stand (first screen, close,
 * further back, not ranking), each with its place on a 1–200 track. A row
 * opens to show who ranks above you for that term.
 */
export function RankBoard({ app }: { app: App }) {
  const q = useAsoKeywords(app.id);
  const save = useSetKeywords();
  const [draft, setDraft] = useState('');
  const inputId = useId();
  const k = q.data;
  const keywords = k?.keywords.map((x) => x.keyword) ?? [];
  const country = k?.country ?? 'us';
  const full = keywords.length >= 25;
  const set = (next: string[], c = country) =>
    save.mutate({ appId: app.id, country: c, keywords: next.slice(0, 25) });

  const add = (e: FormEvent) => {
    e.preventDefault();
    const words = draft
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w && !keywords.includes(w));
    if (words.length === 0) return;
    set([...keywords, ...words]);
    setDraft('');
  };

  return (
    <Panel
      labelledBy="aso-keywords"
      title="Search ranks"
      hint={`Where ${app.name} appears when people search the App Store${k?.checking ? '. Checking now…' : ', checked once a day.'}`}
      action={
        <Select
          label="Storefront"
          value={country}
          options={STOREFRONTS}
          disabled={!k || save.isPending}
          onChange={(c) => set(keywords, c)}
        />
      }
    >
      <form
        onSubmit={add}
        className="mt-4 flex items-center gap-2 rounded-xl border border-border bg-surface-1 py-1 pr-1 pl-3 focus-within:ring-2 focus-within:ring-ring"
      >
        <label htmlFor={inputId} className="sr-only">
          Track a search term
        </label>
        <span aria-hidden="true" className="text-fg-muted [&>svg]:size-3.5">
          <PlusIcon />
        </span>
        <input
          id={inputId}
          value={draft}
          maxLength={200}
          disabled={full}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            full
              ? 'You’re tracking 25, the most at once'
              : 'Add a search term, or several separated by commas'
          }
          className="min-w-0 flex-1 bg-transparent py-1.5 text-[13.5px] outline-none placeholder:text-fg-muted"
        />
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          loading={save.isPending}
          disabledReason={
            full
              ? 'Remove one first: 25 is the most at once'
              : draft.trim()
                ? undefined
                : 'Type a search term first'
          }
        >
          Track
        </Button>
      </form>
      {(save.isError || k?.lastError) && (
        <p role="alert" className="mt-2 text-[12.5px] text-danger">
          {save.isError ? save.error.message : k?.lastError}
        </p>
      )}

      {k && k.keywords.length === 0 ? (
        <Starter
          app={app}
          pending={save.isPending}
          onTrack={(terms) => set([...keywords, ...terms])}
        />
      ) : (
        k && (
          <Zones k={k} me={app.ascAppId} onRemove={(w) => set(keywords.filter((x) => x !== w))} />
        )
      )}
      {k && k.competitors.length > 0 && <Competitors list={k.competitors} />}
    </Panel>
  );
}

function Zones({
  k,
  me,
  onRemove,
}: {
  k: AsoKeywords;
  me: string | null;
  onRemove: (w: string) => void;
}) {
  return (
    <div className="mt-5 flex flex-col gap-5">
      {ZONES.map((z) => {
        const rows = k.keywords.filter((r) => zoneOf(r.rank) === z.zone && r.checkedOn !== null);
        if (rows.length === 0) return null;
        return (
          <section key={z.zone} aria-label={`${z.title}: ${rows.length}`}>
            <h4 className="flex items-baseline gap-2 text-[12.5px]">
              <span aria-hidden="true" className={cn('size-2 rounded-full', z.dot)} />
              <span className="font-semibold">{z.title}</span>
              <span className="text-fg-muted tabular-nums">{rows.length}</span>
              <span className="text-fg-muted">· {z.hint}</span>
            </h4>
            <ul className="mt-1.5 divide-y divide-border rounded-xl border border-border bg-card">
              {rows.map((r) => (
                <Row key={r.keyword} row={r} me={me} onRemove={() => onRemove(r.keyword)} />
              ))}
            </ul>
          </section>
        );
      })}
      {k.keywords.some((r) => r.checkedOn === null) && (
        <p className="text-[12.5px] text-fg-muted">
          Checking{' '}
          {k.keywords
            .filter((r) => r.checkedOn === null)
            .map((r) => `“${r.keyword}”`)
            .join(', ')}
          …
        </p>
      )}
    </div>
  );
}

function Row({ row, me, onRemove }: { row: KeywordRank; me: string | null; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // Log scale: moving from #40 to #20 matters less than #4 to #2.
  const x = row.rank === null ? 100 : (Math.log(row.rank) / Math.log(200)) * 100;
  return (
    <li>
      <div className="flex items-center gap-3 px-3 py-2">
        <IconButton
          label={open ? `Hide results for “${row.keyword}”` : `Show who ranks for “${row.keyword}”`}
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={cn('inline-flex [&>svg]:size-4', open ? '' : '-rotate-90')}>
            <ChevronIcon />
          </span>
        </IconButton>
        <span className="w-[34%] min-w-0 truncate text-[13.5px] font-medium">{row.keyword}</span>
        <span className="w-14 text-right text-[15px] font-bold tabular-nums">
          {row.rank === null ? '–' : `#${row.rank}`}
        </span>
        <span
          className={cn(
            'w-12 text-[12px] font-medium tabular-nums',
            row.change === null || row.change === 0
              ? 'text-fg-muted'
              : row.change > 0
                ? 'text-success'
                : 'text-danger',
          )}
        >
          {row.change === null
            ? ''
            : row.change === 0
              ? 'same'
              : `${row.change > 0 ? '▲' : '▼'}${Math.abs(row.change)}`}
          {row.change !== null && row.change !== 0 && (
            <span className="sr-only">
              {row.change > 0 ? ' places up this week' : ' places down this week'}
            </span>
          )}
        </span>
        {/* Where on the first 200 results: green zone first screen, amber close. */}
        <span
          aria-hidden="true"
          className="relative hidden h-2 min-w-0 flex-1 rounded-full bg-fg/[0.06] @2xl:block"
        >
          <span
            className="absolute inset-y-0 left-0 rounded-l-full bg-success/20"
            style={{ width: `${(Math.log(10) / Math.log(200)) * 100}%` }}
          />
          <span
            className="absolute inset-y-0 bg-accent/15"
            style={{
              left: `${(Math.log(10) / Math.log(200)) * 100}%`,
              width: `${((Math.log(30) - Math.log(10)) / Math.log(200)) * 100}%`,
            }}
          />
          {row.rank === null && (
            <span className="absolute top-1/2 right-0 size-3 -translate-y-1/2 rounded-full border-2 border-fg/30 bg-card" />
          )}
          {row.rank !== null && (
            <span
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-fg"
              style={{ left: `${x}%` }}
            />
          )}
        </span>
        <IconButton
          label={`Stop tracking “${row.keyword}”`}
          size="sm"
          tipAlign="end"
          onClick={onRemove}
        >
          <CloseIcon />
        </IconButton>
      </div>
      {open && (
        <div id={panelId} className="border-t border-border bg-surface-1/60 px-4 py-3">
          <p className="text-[12px] text-fg-muted">
            Top results for “{row.keyword}”
            {row.history.length > 1 &&
              ` · your best in ${row.history.length} days: ${(() => {
                const r = row.history.flatMap((h) => (h.rank === null ? [] : [h.rank]));
                return r.length ? `#${Math.min(...r)}` : 'not ranked';
              })()}`}
          </p>
          <ol className="mt-2 grid gap-x-6 gap-y-1 text-[12.5px] @xl:grid-cols-2">
            {row.top.map((a, i) => (
              <li
                key={a.id}
                className={cn(
                  'flex items-baseline gap-2',
                  a.id === me && 'font-semibold text-accent',
                )}
              >
                <span className="w-5 text-right text-fg-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">
                  {a.id === me ? `${a.name} (you)` : a.name}
                </span>
                <span className="text-[11.5px] text-fg-muted tabular-nums">
                  {a.rating !== null ? `${a.rating.toFixed(1)}★ ` : ''}
                  {compact(a.ratings)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

function Competitors({ list }: { list: AsoKeywords['competitors'] }) {
  return (
    <div className="mt-6 border-t border-border pt-5">
      <h4 className="text-[13px] font-semibold">Who you’re up against</h4>
      <p className="mt-0.5 text-[12.5px] text-fg-muted">
        Apps in the top 10 for your terms, most frequent first.
      </p>
      <ul className="mt-3 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
        {list.slice(0, 6).map((c) => (
          <li key={c.id} className="rounded-xl border border-border px-3.5 py-3">
            <p className="line-clamp-2 text-[13px] leading-snug font-medium">{c.name}</p>
            <p className="mt-1.5 flex items-baseline gap-1.5 text-[12px] text-fg-muted tabular-nums">
              {c.rating !== null && (
                <span className="font-semibold text-fg">{c.rating.toFixed(1)}★</span>
              )}
              <span>{compact(c.ratings)} ratings</span>
            </p>
            <p className="mt-0.5 text-[12px] text-fg-muted">
              {c.appearances === 1
                ? 'Top 10 for one of your terms'
                : `Top 10 for ${c.appearances} of your terms`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STARTER_SOURCE: [RegExp, string][] = [
  [/app’s name/, 'Your brand'],
  [/after your brand/, 'From your name'],
  [/subtitle/, 'From your subtitle'],
  [/keyword field/, 'In your keywords'],
];

/** First run: the terms the listing already aims at, ticked, one button to track them. */
function Starter({
  app,
  pending,
  onTrack,
}: {
  app: App;
  pending: boolean;
  onTrack: (terms: string[]) => void;
}) {
  const ideas = (useAsoInsights(app.id).data?.ideas ?? []).filter((i) => i.source === 'starter');
  const [off, setOff] = useState<Set<string>>(new Set());
  const picked = ideas.filter((i) => !off.has(i.term)).map((i) => i.term);
  if (ideas.length === 0)
    return (
      <p className="mt-5 text-[13px] text-fg-muted">
        No search terms yet. Add the words someone would type to find an app like {app.name}.
      </p>
    );
  return (
    <fieldset className="mt-5 rounded-xl border border-border bg-surface-1/60 px-4 py-4">
      <legend className="sr-only">Suggested search terms</legend>
      <p className="text-[14px] font-semibold">Start with what your listing aims at</p>
      <p className="mt-0.5 text-[12.5px] text-fg-muted">
        Tomorrow you’ll see where each one ranks, and ideas for better terms.
      </p>
      <ul className="mt-3 grid gap-x-6 gap-y-1 @xl:grid-cols-2">
        {ideas.map((i) => {
          const from = STARTER_SOURCE.find(([re]) => re.test(i.why))?.[1] ?? 'From your listing';
          return (
            <li key={i.term}>
              <label className="flex cursor-pointer items-baseline gap-2.5 rounded-lg px-1 py-1.5 text-[13.5px] hover:bg-fg/[0.04]">
                <input
                  type="checkbox"
                  checked={!off.has(i.term)}
                  onChange={() =>
                    setOff((s) => {
                      const n = new Set(s);
                      if (n.has(i.term)) n.delete(i.term);
                      else n.add(i.term);
                      return n;
                    })
                  }
                  className="translate-y-[2px] accent-[var(--accent)]"
                />
                <span className="font-medium">{i.term}</span>
                <span className="text-[12px] text-fg-muted">{from}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <Button
        variant="primary"
        size="sm"
        className="mt-3"
        loading={pending}
        disabledReason={picked.length ? undefined : 'Tick at least one term'}
        onClick={() => onTrack(picked)}
      >
        Track {picked.length} term{picked.length === 1 ? '' : 's'}
      </Button>
    </fieldset>
  );
}
