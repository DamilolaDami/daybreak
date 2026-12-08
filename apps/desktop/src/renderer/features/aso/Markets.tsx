import type { App, AsoMarkets, Market } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { askAgent } from '../../lib/agent-store';
import { useAsoMarkets } from '../../lib/ipc';
import { Flag } from './Flag';
import { compact, Panel } from './parts';

const pct = (v: number) => `${Math.round(v * 100)}%`;

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** The languages the listing has now, in words ("English", "English and German"). */
function listingLanguages(m: AsoMarkets): string | null {
  if (!m.locales?.length) return null;
  const names = new Intl.DisplayNames(['en'], { type: 'language' });
  const base = m.locales.map((l) => names.of(l.startsWith('zh') ? l : (l.split('-')[0] ?? l)));
  return list([...new Set(base.filter((n): n is string => Boolean(n)))]);
}

/** One sentence that answers "am I missing anyone?". */
export function marketsAnswer(name: string, m: AsoMarkets): string {
  const gaps = m.markets.filter((x) => m.gaps.includes(x.territory));
  if (gaps.length === 0)
    return m.locales === null
      ? `Where the people who see ${name} are, over the last ${m.days} days.`
      : `Your page is in the language of every country that brings real traffic.`;
  const share = gaps.reduce((n, x) => n + x.share, 0);
  const langs = listingLanguages(m);
  return `${list(gaps.map((g) => g.name))} ${gaps.length === 1 ? 'brings' : 'bring'} ${pct(share)} of the people who see ${name}, but your page there is ${langs ? `only in ${langs}` : 'not in their language'}.`;
}

/** Ask the agent to draft the translation as a plan; nothing changes until it's approved. */
function translate(app: App, g: Market) {
  askAgent(
    `Translate ${app.name}’s App Store listing into ${g.language} (${g.locale}) for ${g.name}, and propose it as a plan. Use get_localizations first. Write the name, subtitle, keywords, description and promotional text naturally for that market, and pick keywords people there actually search for instead of translating the English ones word for word.`,
    { view: 'App', appName: app.name, appId: app.id, tab: 'aso' },
  );
}

/**
 * Countries the people who see the app are in, and which ones get a page
 * that isn't in their language. Each gap gets one action: draft a translation.
 */
export function Markets({ app }: { app: App }) {
  const q = useAsoMarkets(app.id);
  const m = q.data;
  if (q.isPending)
    return (
      <div
        aria-hidden="true"
        className="h-40 animate-pulse rounded-[22px] bg-fg/[0.04] motion-reduce:animate-none"
      />
    );
  if (q.isError)
    return (
      <p role="alert" className="text-[12.5px] text-danger">
        Couldn’t load countries: {q.error.message}
      </p>
    );
  if (!m || m.markets.length === 0) return null;
  const gaps = m.markets.filter((x) => m.gaps.includes(x.territory));

  return (
    <Panel
      labelledBy="aso-markets"
      level={4}
      title="Where they are"
      hint={marketsAnswer(app.name, m)}
    >
      {gaps.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {gaps.map((g) => (
            <li
              key={g.territory}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-1/60 px-4 py-3"
            >
              <Flag code={g.code} className="h-4 w-6" />
              <p className="min-w-0 flex-1 basis-64 text-[13px]">
                <span className="font-semibold">{g.name}</span>{' '}
                <span className="text-fg-muted">
                  {pct(g.share)} of views.{' '}
                  {g.conversion !== null && m.localizedConversion !== null
                    ? `${pct(g.conversion)} of visitors there download, against ${pct(m.localizedConversion)} where your page is in their language.`
                    : `Your page there isn’t in ${g.language}.`}
                </span>
              </p>
              <Button
                size="sm"
                variant="secondary"
                tooltip="The agent drafts it as a plan; nothing changes until you approve"
                onClick={() => translate(app, g)}
              >
                Translate into {g.language}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <table className="mt-4 w-full border-collapse text-[13px]">
        <caption className="sr-only">
          Countries by share of views over the last {m.days} days
        </caption>
        <thead>
          <tr className="text-[11px] font-medium tracking-[0.04em] text-fg-muted uppercase">
            <th scope="col" className="pb-2 text-left font-medium">
              Country
            </th>
            <th scope="col" className="w-20 pb-2 text-right font-medium">
              Share
            </th>
            <th scope="col" className="w-24 pb-2 text-right font-medium">
              Downloaded
            </th>
            <th scope="col" className="hidden w-44 pb-2 pl-6 text-left font-medium @2xl:table-cell">
              Your page
            </th>
          </tr>
        </thead>
        <tbody>
          {m.markets.map((x) => (
            <tr key={x.territory} className="border-t border-border">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                <span className="inline-flex items-center gap-2.5">
                  <Flag code={x.code} />
                  {x.name}
                </span>
              </th>
              <td className="py-2 text-right tabular-nums">
                <span className="font-semibold">{pct(x.share)}</span>
                <span className="ml-1.5 text-[11.5px] text-fg-muted">{compact(x.impressions)}</span>
              </td>
              <td className="py-2 text-right font-semibold tabular-nums">
                {x.conversion === null ? (
                  <span className="text-fg-muted">–</span>
                ) : (
                  pct(x.conversion)
                )}
              </td>
              <td className="hidden py-2 pl-6 text-[12.5px] @2xl:table-cell">
                <PageLanguage market={x} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {m.notes.map((n) => (
        <p key={n} className="mt-3 text-[12px] text-fg-muted">
          {n}
        </p>
      ))}
    </Panel>
  );
}

function PageLanguage({ market: x }: { market: Market }) {
  if (!x.language) return <span className="text-fg-muted">–</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn('size-1.5 rounded-full', x.localized ? 'bg-success' : 'bg-accent')}
      />
      <span className={x.localized ? 'text-fg-muted' : 'text-fg'}>
        {x.localized ? `In ${x.language}` : `Not in ${x.language}`}
      </span>
    </span>
  );
}
