import { useId, useState, type FormEvent } from 'react';
import type { App, AsoKeywords, KeywordRank, TermPopularity } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { ChevronIcon, CloseIcon, PlusIcon } from '../../icons';
import { useAsoKeywords, useAsoPopularity, useSetKeywords } from '../../lib/ipc';
import { Select } from '../settings/parts';
import { compact, Panel, ZONES, zoneOf } from './parts';
import { PopularityMeter, PopularityNote } from './Popularity';
import { Starter } from './StarterTerms';
import { Competitors } from './Competitors';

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
  const pop = useAsoPopularity(country, keywords).data;
  const byTerm = new Map(pop?.terms.map((t) => [t.term, t]));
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
      title="Where you rank in search"
      hint={`${app.name}’s place in App Store results for the words you track. The top 10 is what people see without scrolling${k?.checking ? '. Checking now…' : '. Checked once a day.'}`}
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
          <Zones
            k={k}
            me={app.ascAppId}
            popularity={pop?.connected && !pop.error ? byTerm : null}
            onRemove={(w) => set(keywords.filter((x) => x !== w))}
          />
        )
      )}
      {k && k.keywords.length > 0 && <PopularityNote pop={pop} />}
      {k && k.competitors.length > 0 && <Competitors list={k.competitors} />}
    </Panel>
  );
}

function Zones({
  k,
  me,
  popularity,
  onRemove,
}: {
  k: AsoKeywords;
  me: string | null;
  /** Apple Ads popularity by term; null when not connected. */
  popularity: Map<string, TermPopularity> | null;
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
                <Row
                  key={r.keyword}
                  row={r}
                  me={me}
                  popularity={popularity ? (popularity.get(r.keyword) ?? 'unlisted') : null}
                  onRemove={() => onRemove(r.keyword)}
                />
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

function Row({
  row,
  me,
  popularity,
  onRemove,
}: {
  row: KeywordRank;
  me: string | null;
  popularity: TermPopularity | 'unlisted' | null;
  onRemove: () => void;
}) {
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
        {popularity && <PopularityMeter p={popularity} />}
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
