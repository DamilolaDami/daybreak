import { useState, type ReactNode } from 'react';
import type { App } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { ChartIcon, RefreshIcon, SparkIcon } from '../../icons';
import { askAgent } from '../../lib/agent-store';
import { useAsoFunnel, useSyncAso } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { Segmented } from '../app/Segmented';
import { AsoInsights, ProductPageTests } from './AsoInsights';
import { ChangeImpact } from './ChangeImpact';
import { FunnelHero } from './FunnelHero';
import { NextSteps } from './NextSteps';
import { RankBoard } from './RankBoard';
import { SectionNav } from './SectionNav';

export { rate } from './parts';

type Period = 7 | 30 | 90;

/**
 * Search & ASO for one app. "Start here" says what to do; then four parts,
 * named in the sticky bar in the same order: Traffic (the funnel), Search
 * ranks, Your listing (check + terms to try), and Changes (did it work,
 * product page tests). Cause before effect: what you could change comes
 * before how past changes went.
 */
export function AsoTab({ app }: { app: App }) {
  const [days, setDays] = useState<Period>(30);
  const q = useAsoFunnel(app.id, days);
  const sync = useSyncAso();
  const f = q.data;
  return (
    // Sections stop below the sticky bar when jumped to.
    <div className="flex w-full max-w-[1080px] flex-col gap-6 px-8 pt-7 pb-14 [&_section]:scroll-mt-16">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] leading-tight font-bold tracking-[-0.02em]">
            Search &amp; ASO
          </h2>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            From Apple’s App Store analytics and App Store search
            {f?.lastSyncedAt ? ` · updated ${ago(f.lastSyncedAt)}` : ''}
          </p>
        </div>
        <Segmented
          label="Period"
          value={`${days}`}
          onChange={(v) => setDays(Number(v) as Period)}
          options={[
            { id: '7', label: '7 days' },
            { id: '30', label: '30 days' },
            { id: '90', label: '90 days' },
          ]}
        />
        <Button
          variant="secondary"
          size="sm"
          loading={sync.isPending}
          tooltip="Fetch new analytics reports and check keyword ranks"
          onClick={() => sync.mutate(app.id)}
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <RefreshIcon />
          </span>
          Check now
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            askAgent(
              `Look at ${app.name}’s App Store funnel, keyword ranks and competitors. Where are people dropping off, and what one listing change would you test first?`,
              { view: 'App', appName: app.name, appId: app.id, tab: 'aso' },
            )
          }
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <SparkIcon />
          </span>
          Ask the agent
        </Button>
      </header>
      <NextSteps app={app} funnel={f} />
      <SectionNav />
      {f ? (
        <FunnelHero app={app} f={f} days={days} />
      ) : q.isError ? (
        <Banner
          tone="danger"
          title="Couldn’t read App Store analytics"
          body="Something went wrong reading saved reports."
        />
      ) : (
        <div
          aria-busy="true"
          aria-label="Loading analytics"
          className="h-[220px] animate-pulse rounded-[26px] bg-fg/[0.05] motion-reduce:animate-none"
        />
      )}
      <RankBoard app={app} />
      <AsoInsights app={app} />
      <ChangeImpact app={app} />
      <ProductPageTests app={app} />
    </div>
  );
}

/** A full-width notice row: icon, sentence, optional action (never a chip). */
export function Banner({
  title,
  body,
  action,
  error,
  tone = 'info',
}: {
  title: string;
  body: string;
  action?: ReactNode;
  error?: string | null;
  tone?: 'info' | 'danger';
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'card flex items-start gap-3 px-5 py-4',
        tone === 'danger' && 'bg-danger/[0.05]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('mt-0.5 [&>svg]:size-4', tone === 'danger' ? 'text-danger' : 'text-accent')}
      >
        <ChartIcon />
      </span>
      <div className="min-w-0 flex-1 text-[13px] leading-5">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 max-w-[70ch] text-fg-muted">{body}</p>
        {error && <p className="mt-1 text-danger">{error}</p>}
      </div>
      {action}
    </div>
  );
}
