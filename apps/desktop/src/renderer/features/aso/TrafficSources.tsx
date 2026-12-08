import type { AsoFunnel } from '@daybreak/contracts';
import { compact, rate } from './parts';

/** Apple's traffic source names in plain words, and how people came that way. */
const SOURCES: Record<string, [name: string, how: string]> = {
  'App Store search': ['Searching', 'by searching'],
  'App Store browse': ['Browsing the store', 'by browsing the store'],
  'Web referrer': ['Links on websites', 'through links on websites'],
  'App referrer': ['Links in other apps', 'through links in other apps'],
  'Event notification': ['In-app events', 'through in-app events'],
  'Institutional purchase': ['Bought by organizations', 'through organization purchases'],
};

const nameOf = (source: string) => SOURCES[source]?.[0] ?? source;
const howOf = (source: string) => SOURCES[source]?.[1] ?? `from ${source}`;
const share = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–';

type Source = AsoFunnel['sources'][number];

/** One sentence: where most people come from, and which source converts best. */
export function takeaway(name: string, sources: Source[]): string | null {
  const seen = sources.reduce((n, s) => n + s.impressions, 0);
  const top = [...sources].sort((a, b) => b.impressions - a.impressions)[0];
  if (!top || seen === 0) return null;
  const first = `Most people find ${name} ${howOf(top.source)} (${share(top.impressions, seen)}).`;
  // Ignore tiny sources: 3 of 4 visitors downloading says little.
  const best = sources
    .filter((s) => s.pageViews >= 50)
    .sort((a, b) => b.gets / b.pageViews - a.gets / a.pageViews)[0];
  if (!best) return first;
  const conv = rate(best.gets, best.pageViews);
  return best.source === top.source
    ? `${first} Those visitors also download most often: ${conv}.`
    : `${first} Visitors who came ${howOf(best.source)} download most often: ${conv}.`;
}

/**
 * Traffic by source as a small table: each source's share of the people who
 * saw the app (with a bar), and how many of its page visitors downloaded.
 */
export function TrafficSources({ name, f }: { name: string; f: AsoFunnel }) {
  const sources = [...f.sources].sort((a, b) => b.impressions - a.impressions);
  const seen = sources.reduce((n, s) => n + s.impressions, 0);
  const max = Math.max(1, ...sources.map((s) => s.impressions));
  const summary = takeaway(name, sources);

  return (
    <section
      aria-labelledby="aso-sources"
      className="flex flex-col rounded-[22px] border border-border bg-card px-6 py-5"
    >
      <h4 id="aso-sources" className="text-[15px] font-semibold">
        How people find you
      </h4>
      {summary && <p className="mt-1 text-[13px] text-fg-muted">{summary}</p>}

      {sources.length === 0 ? (
        <p className="mt-4 text-[13px] text-fg-muted">No traffic reported for these days yet.</p>
      ) : (
        <table className="mt-4 w-full border-collapse text-[13px]">
          <caption className="sr-only">
            Traffic by source over the last {f.days.length} days
          </caption>
          <thead>
            <tr className="text-[11px] font-medium tracking-[0.04em] text-fg-muted uppercase">
              <th scope="col" className="pb-2 text-left font-medium">
                Where
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-medium">
                Share
              </th>
              <th scope="col" className="w-24 pb-2 text-right font-medium">
                Downloaded
              </th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.source} className="border-t border-border align-top">
                <th scope="row" className="py-2 pr-3 text-left font-normal">
                  <span className="block font-medium">{nameOf(s.source)}</span>
                  <span
                    aria-hidden="true"
                    className="mt-1.5 block h-1 overflow-hidden rounded-full bg-fg/[0.06]"
                  >
                    <span
                      className="block h-full rounded-full bg-chart-1"
                      style={{ width: `${Math.max(2, (s.impressions / max) * 100)}%` }}
                    />
                  </span>
                </th>
                <td className="py-2 text-right tabular-nums">
                  <span className="block font-semibold">{share(s.impressions, seen)}</span>
                  <span className="block text-[11.5px] text-fg-muted">
                    {compact(s.impressions)}
                  </span>
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  {rate(s.gets, s.pageViews)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className="mt-auto pt-4 text-[11.5px] text-fg-muted">
        Downloaded is of the visitors from there. {f.daysAvailable} of {f.days.length} days in;
        recent days can still grow.
      </p>
    </section>
  );
}
