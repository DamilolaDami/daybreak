import { useEffect, useRef } from 'react';
import type { BriefTask } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { askAgent } from '../../lib/agent-store';
import { useApps, useBriefRules, useDailyBrief, useRefreshBrief } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { useOpenWaitingPlans } from '../plans/open-waiting';
import { BriefHero } from './BriefHero';
import { BriefStories, BriefWins } from './BriefStories';
import { BriefTasks } from './BriefTasks';
import { RecapBanner } from '../recap/RecapDialog';

/** A brief older than this is rewritten when Today opens (quietly, no notification). */
const STALE_MS = 30 * 60_000;

/** Today: the morning brief, written once a day and refreshed when you look. */
export function BriefView() {
  const apps = useApps();
  const q = useDailyBrief();
  const refresh = useRefreshBrief();
  const rules = useBriefRules().data;
  const ui = useUi();
  const openWaiting = useOpenWaitingPlans();
  const checked = useRef(false);
  const b = q.data;

  useEffect(() => {
    if (!b || checked.current) return;
    checked.current = true;
    if (Date.now() - b.generatedAt > STALE_MS) refresh.mutate();
  }, [b, refresh]);

  if (apps.data?.length === 0) return <Welcome onAdd={() => ui.openAddApp()} />;
  if (!b) {
    return (
      <div className="flex w-full max-w-[1080px] flex-col gap-6 px-8 pt-8 pb-12" aria-busy="true">
        <div className="h-[300px] animate-pulse rounded-[28px] bg-fg/[0.05] motion-reduce:animate-none" />
        <div className="grid gap-4 @4xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[230px] animate-pulse rounded-[22px] bg-fg/[0.05] motion-reduce:animate-none"
            />
          ))}
        </div>
        {q.isError && (
          <p role="alert" className="text-danger">
            Couldn’t write today’s brief.
          </p>
        )}
      </div>
    );
  }

  const open = (t: BriefTask) => {
    const x = t.target;
    if (x.type === 'reviews') {
      if (x.appId) ui.openApp(x.appId, 'reviews');
      else ui.go('reviews');
    } else if (x.type === 'plan') ui.openPlan(x.planId);
    else if (x.type === 'plans') openWaiting();
    else if (x.type === 'crashes') ui.openCrashes(x.appId);
    else if (x.type === 'app') ui.openApp(x.appId, x.tab);
    else ui.openSettings(x.section);
  };
  // The next scheduled brief after this one (derived, so render stays pure).
  const hour = rules?.hour ?? 8;
  const next = new Date(b.generatedAt);
  next.setHours(hour, 0, 0, 0);
  if (next.getTime() <= b.generatedAt) next.setDate(next.getDate() + 1);

  return (
    <div className="flex w-full max-w-[1080px] flex-col gap-10 px-8 pt-8 pb-16">
      <BriefHero
        brief={b}
        refreshing={refresh.isPending}
        onRefresh={() => refresh.mutate()}
        onAsk={() =>
          askAgent(
            'Walk me through today’s brief: what matters most across my apps, and what should I do first?',
            { view: 'Today', appName: null },
          )
        }
      />
      <RecapBanner />
      <BriefTasks
        brief={b}
        onOpen={open}
        onAsk={(prompt) => askAgent(prompt, { view: 'Today', appName: null })}
        onMore={openWaiting}
      />
      <BriefStories brief={b} onOpen={(id) => ui.openApp(id, 'sales')} />
      <BriefWins brief={b} />
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-5 text-[12.5px] text-fg-muted">
        <span>
          Next brief{' '}
          {next.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}
        </span>
        {(b.muted.apps > 0 || b.muted.shortReviews > 0) && (
          <span>
            Muted:{' '}
            {[
              b.muted.apps ? `${b.muted.apps} app${b.muted.apps === 1 ? '' : 's'}` : null,
              b.muted.shortReviews
                ? `${b.muted.shortReviews} short review${b.muted.shortReviews === 1 ? '' : 's'}`
                : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-7 px-2 text-[12.5px]"
          onClick={() => ui.openSettings('general')}
        >
          Brief settings
        </Button>
      </footer>
    </div>
  );
}

function Welcome({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex w-full max-w-[1080px] flex-col px-8 pt-8 pb-16">
      <header className="relative isolate overflow-hidden rounded-[28px] border border-border bg-card px-10 py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              'radial-gradient(60% 85% at 88% 118%, color-mix(in oklab, var(--accent) 38%, transparent) 0%, transparent 62%)',
          }}
        />
        <p className="text-[12.5px] font-semibold tracking-[0.08em] text-accent uppercase">
          Welcome to Daybreak
        </p>
        <h1 className="mt-4 max-w-[20ch] text-[40px] leading-[1.05] font-bold tracking-[-0.035em]">
          Every morning, your apps in one minute.
        </h1>
        <p className="mt-4 max-w-[56ch] text-[17px] leading-[1.6] text-fg/75">
          Connect an app and Daybreak writes you a brief each morning: who’s unhappy, what’s
          selling, what’s waiting, and the three things worth doing first. The agent does the store
          work; you approve it.
        </p>
        <Button variant="primary" className="mt-8" onClick={onAdd}>
          Add your first app
        </Button>
      </header>
    </div>
  );
}
