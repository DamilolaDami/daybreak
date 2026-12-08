import type { App, AsoMarkets, Market } from '@daybreak/contracts';
import { cn } from '@daybreak/ui';
import { askAgent } from '../../lib/agent-store';
import { useAsoMarkets } from '../../lib/ipc';
import { Flag } from './Flag';
import { Panel } from './parts';
import { CoverageStrip, coverage, GapCard, pct, STRIPES } from './MarketsParts';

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
      hint={`By App Store country, over the last ${m.days} days. ${m.locales === null ? marketsAnswer(app.name, m) : ''}`.trim()}
    >
      <Coverage name={app.name} m={m} />
      <CoverageStrip m={m} />
      {gaps.length > 0 && (
        <ul className="mt-6 grid gap-3 @2xl:grid-cols-2">
          {gaps.map((g) => (
            <GapCard
              key={g.territory}
              gap={g}
              base={m.localizedConversion}
              onTranslate={() => translate(app, g)}
            />
          ))}
        </ul>
      )}

      <table className="mt-6 w-full border-collapse text-[13px]">
        <caption className="sr-only">
          Countries by share of views over the last {m.days} days
        </caption>
        <thead>
          <tr className="text-[11px] font-medium tracking-[0.04em] text-fg-muted uppercase">
            <th scope="col" className="pb-2 text-left font-medium">
              Country
            </th>
            <th scope="col" className="w-32 pb-2 text-right font-medium">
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
                <span className="inline-flex items-center justify-end gap-2.5">
                  <span
                    aria-hidden="true"
                    className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-fg/[0.06] @xl:block"
                  >
                    <span
                      className={cn(
                        'block h-full rounded-full',
                        x.localized ? 'bg-accent/80' : STRIPES,
                      )}
                      style={{
                        width: `${Math.max(4, (x.share / (m.markets[0]?.share || 1)) * 100)}%`,
                      }}
                    />
                  </span>
                  <span className="w-9 font-semibold">{pct(x.share)}</span>
                </span>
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

/** The headline: how much of the traffic gets a page it can read. */
function Coverage({ name, m }: { name: string; m: AsoMarkets }) {
  if (m.locales === null) return null;
  const c = coverage(m);
  return (
    <p className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="text-[40px] leading-none font-bold tracking-[-0.035em] tabular-nums">
        {pct(c.inLanguage)}
      </span>
      <span className="max-w-[42ch] text-[13px] text-fg-muted">
        of the people who see {name} get your page in their language
        {c.missing > 0 ? (
          <>
            . <span className="font-medium text-fg">{pct(c.missing)}</span> don’t.
          </>
        ) : (
          '.'
        )}
      </span>
    </p>
  );
}

function PageLanguage({ market: x }: { market: Market }) {
  if (!x.language) return <span className="text-fg-muted">–</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn('size-2 rounded-full', x.localized ? 'bg-accent/80' : STRIPES)}
      />
      <span className={x.localized ? 'text-fg-muted' : 'text-fg'}>
        {x.localized ? `In ${x.language}` : `Not in ${x.language}`}
      </span>
    </span>
  );
}
