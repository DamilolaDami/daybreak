import { useState, type FormEvent } from 'react';
import type { App, KeywordRank } from '@daybreak/contracts';
import { Button, IconButton, TextField, cn } from '@daybreak/ui';
import { CloseIcon } from '../../icons';
import { useAsoKeywords, useSetKeywords } from '../../lib/ipc';
import { Select } from '../settings/parts';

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

/** Tracked search terms: where the app ranks, how that moved, and who's above it. */
export function AsoKeywords({ app }: { app: App }) {
  const q = useAsoKeywords(app.id);
  const save = useSetKeywords();
  const [draft, setDraft] = useState('');
  const k = q.data;
  const keywords = k?.keywords.map((x) => x.keyword) ?? [];
  const country = k?.country ?? 'us';
  const full = keywords.length >= 25;

  const set = (next: string[], c = country) =>
    save.mutate({ appId: app.id, country: c, keywords: next });
  const add = (e: FormEvent) => {
    e.preventDefault();
    const words = draft
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w && !keywords.includes(w));
    if (words.length === 0) return;
    set([...keywords, ...words].slice(0, 25));
    setDraft('');
  };

  return (
    <section aria-labelledby="aso-keywords" className="card px-6 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 id="aso-keywords" className="text-[14px] font-semibold">
            Keywords
          </h3>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            Where {app.name} shows up when people search the App Store. Checked once a day
            {k?.checking ? '; checking now…' : '.'}
          </p>
        </div>
        <Select
          label="Storefront"
          value={country}
          options={STOREFRONTS}
          disabled={!k || save.isPending}
          onChange={(c) => set(keywords, c)}
        />
      </div>

      <form onSubmit={add} className="mt-4 flex items-end gap-2">
        <TextField
          label="Track a search term"
          hint={full ? 'You’re tracking 25, the most at once.' : 'Separate several with commas.'}
          placeholder="meal planner, calorie counter"
          value={draft}
          maxLength={200}
          disabled={full}
          onChange={(e) => setDraft(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Button
          type="submit"
          variant="secondary"
          className="mb-[22px]"
          loading={save.isPending}
          {...(full ? { disabledReason: 'Remove one first: 25 is the most at once' } : {})}
        >
          Track
        </Button>
      </form>
      {(save.isError || k?.lastError) && (
        <p role="alert" className="mt-2 text-[12.5px] text-danger">
          {save.isError ? save.error.message : k?.lastError}
        </p>
      )}

      {k && k.keywords.length > 0 ? (
        <table className="mt-4 w-full text-[13px]">
          <thead className="text-left text-[12px] text-fg-muted">
            <tr>
              <th className="py-1.5 font-medium">Search term</th>
              <th className="py-1.5 text-right font-medium">Rank</th>
              <th className="py-1.5 text-right font-medium">7 days</th>
              <th className="py-1.5 pl-6 font-medium">Top result</th>
              <th className="w-8 py-1.5">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {k.keywords.map((row) => (
              <KeywordRow
                key={row.keyword}
                row={row}
                me={app.ascAppId}
                onRemove={() => set(keywords.filter((w) => w !== row.keyword))}
              />
            ))}
          </tbody>
        </table>
      ) : (
        k && (
          <p className="mt-5 text-[13px] text-fg-muted">
            No search terms yet. Start with the words someone would type to find an app like{' '}
            {app.name}.
          </p>
        )
      )}

      {k && k.competitors.length > 0 && (
        <div className="mt-6 border-t border-border pt-4">
          <h4 className="text-[12.5px] font-semibold text-fg-muted">
            Apps you keep meeting in search
          </h4>
          <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
            {k.competitors.map((c) => (
              <li key={c.id} className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-[12px] text-fg-muted tabular-nums">
                  {c.rating !== null ? `${c.rating.toFixed(1)}★ · ` : ''}
                  {c.ratings.toLocaleString()} ratings · top 10 for {c.appearances}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function KeywordRow({
  row,
  me,
  onRemove,
}: {
  row: KeywordRank;
  me: string | null;
  onRemove: () => void;
}) {
  const leader = row.top.find((t) => t.id !== me);
  return (
    <tr>
      <td className="py-2 font-medium">{row.keyword}</td>
      <td className="py-2 text-right tabular-nums">
        {row.checkedOn === null ? (
          <span className="text-fg-muted">Checking…</span>
        ) : row.rank === null ? (
          <span className="text-fg-muted">Not in top 200</span>
        ) : (
          `#${row.rank}`
        )}
      </td>
      <td
        className={cn(
          'py-2 text-right tabular-nums',
          row.change === null || row.change === 0
            ? 'text-fg-muted'
            : row.change > 0
              ? 'text-success'
              : 'text-danger',
        )}
      >
        {row.change === null
          ? '–'
          : row.change === 0
            ? 'Same'
            : `${row.change > 0 ? '▲' : '▼'} ${Math.abs(row.change)}`}
        {row.change !== null && row.change !== 0 && (
          <span className="sr-only">{row.change > 0 ? ' places up' : ' places down'}</span>
        )}
      </td>
      <td className="max-w-[260px] truncate py-2 pl-6 text-fg-muted">
        {leader
          ? `${leader.name}${leader.rating !== null ? ` · ${leader.rating.toFixed(1)}★` : ''}`
          : '–'}
      </td>
      <td className="py-1 text-right">
        <IconButton
          label={`Stop tracking “${row.keyword}”`}
          size="sm"
          tipAlign="end"
          onClick={onRemove}
        >
          <CloseIcon />
        </IconButton>
      </td>
    </tr>
  );
}
