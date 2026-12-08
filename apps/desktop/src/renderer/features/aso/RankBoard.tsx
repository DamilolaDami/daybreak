import { useId, useState, type FormEvent } from 'react';
import type { App } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { PlusIcon } from '../../icons';
import { useAsoKeywords, useAsoPopularity, useSetKeywords } from '../../lib/ipc';
import { Select } from '../settings/parts';
import { Panel } from './parts';
import { PopularityNote } from './Popularity';
import { KeywordTable } from './KeywordTable';
import { PushDialog } from './PushDialog';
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

/** Tracked search terms: add and remove them, pick the storefront, and read the table. */
export function RankBoard({ app }: { app: App }) {
  const q = useAsoKeywords(app.id);
  const save = useSetKeywords();
  const [draft, setDraft] = useState('');
  const [pushing, setPushing] = useState<string | null>(null);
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
      hint={`${app.name}’s place in App Store results for the words you track. The top 10 is what people see without scrolling. Results differ by country${k?.checking ? '. Checking now…' : '; checked once a day.'}`}
      action={
        <Select
          label="Country"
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
          <KeywordTable
            k={k}
            me={app.ascAppId}
            popularity={pop?.connected && !pop.error ? byTerm : null}
            onRemove={(w) => set(keywords.filter((x) => x !== w))}
            onPush={setPushing}
          />
        )
      )}
      {k && k.keywords.length > 0 && <PopularityNote pop={pop} />}
      {k && k.competitors.length > 0 && <Competitors list={k.competitors} />}
      {pushing && <PushDialog app={app} term={pushing} onClose={() => setPushing(null)} />}
    </Panel>
  );
}
