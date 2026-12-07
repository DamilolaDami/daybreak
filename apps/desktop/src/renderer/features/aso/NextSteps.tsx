import type { App, AsoFunnel, AsoImpact, AsoInsights, AsoKeywords } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { useAsoImpact, useAsoInsights, useAsoKeywords } from '../../lib/ipc';
import { zoneOf } from './parts';

export interface NextStep {
  id: string;
  tone: 'fix' | 'good' | 'info';
  text: string;
  /** The section to jump to, by the id of its heading. */
  target: string;
  action: string;
}

/**
 * The few things on this page worth acting on, most important first, in
 * plain words. Built only from data the page already loaded.
 */
export function nextSteps(input: {
  name: string;
  funnel: AsoFunnel | undefined;
  keywords: AsoKeywords | undefined;
  insights: AsoInsights | undefined;
  impact: AsoImpact | undefined;
}): NextStep[] {
  const out: NextStep[] = [];
  const { funnel: f, keywords: k, insights, impact } = input;

  if (f && (f.setup === 'needs_asc' || f.setup === 'off'))
    out.push({
      id: 'setup',
      tone: 'info',
      text:
        f.setup === 'needs_asc'
          ? `Connect App Store Connect to see how many people find and download ${input.name}.`
          : `Turn on App Store analytics to see how many people find and download ${input.name}.`,
      target: 'aso-funnel',
      action: 'Set it up',
    });

  const fixes = insights?.audit?.findings.filter((x) => x.severity === 'fix') ?? [];
  const first = fixes[0];
  if (first)
    out.push({
      id: 'fix',
      tone: 'fix',
      text:
        fixes.length === 1
          ? `Your listing has one thing costing you search traffic: ${lower(first.title)}.`
          : `Your listing has ${fixes.length} things costing you search traffic, starting with ${lower(first.title)}.`,
      target: 'aso-audit',
      action: 'Fix the listing',
    });

  const latest = impact?.changes[0];
  if (latest) {
    const gets = latest.metrics.find((m) => m.key === 'gets')?.change ?? null;
    const pct = gets === null ? '' : ` ${Math.round(Math.abs(gets) * 100)}%`;
    const said =
      latest.verdict === 'better'
        ? { tone: 'good' as const, text: `Since “${latest.title}”, downloads are up${pct}.` }
        : latest.verdict === 'worse'
          ? { tone: 'fix' as const, text: `Since “${latest.title}”, downloads are down${pct}.` }
          : latest.verdict === 'too_early'
            ? {
                tone: 'info' as const,
                text: `“${latest.title}” is too new to judge. Check back in ${Math.max(1, 7 - latest.daysAfter)} day${7 - latest.daysAfter === 1 ? '' : 's'}.`,
              }
            : null;
    if (said) out.push({ id: 'impact', ...said, target: 'aso-impact', action: 'See what changed' });
  }

  if (k && k.keywords.length === 0)
    out.push({
      id: 'track',
      tone: 'info',
      text: 'Add the words people would type to find an app like yours, and Daybreak checks your rank every day.',
      target: 'aso-keywords',
      action: 'Add search terms',
    });
  else if (k) {
    const close = k.keywords.filter((r) => zoneOf(r.rank) === 'close').length;
    if (close > 0)
      out.push({
        id: 'close',
        tone: 'info',
        text: `${close === 1 ? 'One search term ranks' : `${close} search terms rank`} 11–30. Using ${close === 1 ? 'it' : 'them'} in your name or subtitle can bring ${close === 1 ? 'it' : 'them'} onto the first screen.`,
        target: 'aso-keywords',
        action: 'See ranks',
      });
  }
  return out.slice(0, 3);
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const DOT: Record<NextStep['tone'], string> = {
  fix: 'bg-danger',
  good: 'bg-success',
  info: 'bg-accent',
};

/** Scroll to a section and move focus there, so keyboard users land on it too. */
function jump(id: string) {
  const heading = document.getElementById(id);
  if (!heading) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  (heading.closest('section') ?? heading).scrollIntoView({
    behavior: reduce ? 'auto' : 'smooth',
    block: 'start',
  });
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

/** "Start here": the top of the Search & ASO tab. */
export function NextSteps({ app, funnel }: { app: App; funnel: AsoFunnel | undefined }) {
  const steps = nextSteps({
    name: app.name,
    funnel,
    keywords: useAsoKeywords(app.id).data,
    insights: useAsoInsights(app.id).data,
    impact: useAsoImpact(app.id).data,
  });
  return (
    <section
      aria-labelledby="aso-next"
      className="rounded-[22px] border border-border bg-card px-6 py-5"
    >
      <h3 id="aso-next" className="text-[15px] font-semibold tracking-[-0.01em]">
        Start here
      </h3>
      <p className="mt-0.5 text-[12.5px] text-fg-muted">
        This page shows how people find {app.name} on the App Store and what to change so more of
        them download it.
      </p>
      {steps.length === 0 ? (
        <p className="mt-3 text-[13px]">
          Nothing needs you right now. The numbers below update every day.
        </p>
      ) : (
        <ol className="mt-3 flex flex-col divide-y divide-border">
          {steps.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <span
                aria-hidden="true"
                className={cn('size-2 shrink-0 rounded-full', DOT[s.tone])}
              />
              <p className="min-w-0 flex-1 basis-64 text-[13.5px]">{s.text}</p>
              <Button size="sm" variant="secondary" onClick={() => jump(s.target)}>
                {s.action}
              </Button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
