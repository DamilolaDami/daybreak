import { useEffect, useState } from 'react';
import type { BriefApp, BriefTarget, BriefTask, UiNavigate } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { CalendarIcon, OpenWindowIcon, RefreshIcon, SunriseIcon } from '../../icons';
import {
  call,
  useAppEvents,
  useBriefRules,
  useDailyBrief,
  useRefreshBrief,
  useWeeklyRecap,
} from '../../lib/ipc';
import { PlanAppIcon, useAppLookup } from '../plans/plan-app';

/** Where a brief item lives in the main window. */
export function navigateFor(t: BriefTarget): UiNavigate {
  switch (t.type) {
    case 'reviews':
      return t.appId
        ? { type: 'ui.navigate', view: 'app', appId: t.appId, tab: 'reviews' }
        : { type: 'ui.navigate', view: 'reviews' };
    case 'plan':
      return { type: 'ui.navigate', view: 'plans', planId: t.planId };
    case 'plans':
      return { type: 'ui.navigate', view: 'plans' };
    case 'crashes':
      return { type: 'ui.navigate', view: 'crashes', ...(t.appId ? { appId: t.appId } : {}) };
    case 'app':
      return { type: 'ui.navigate', view: 'app', appId: t.appId, tab: t.tab };
    case 'settings':
      return { type: 'ui.navigate', view: 'settings' };
  }
}

const openMain = (navigate?: UiNavigate) =>
  void call('menubar.openMain', navigate ? { navigate } : {}).catch(() => undefined);
const brief: UiNavigate = { type: 'ui.navigate', view: 'brief' };

const URGENT = new Set<BriefTask['kind']>(['rejection', 'failed_plan', 'unhappy_reviews', 'crash']);
const dot = (k: BriefTask['kind']) =>
  URGENT.has(k)
    ? 'bg-danger'
    : k === 'reviews'
      ? 'bg-success'
      : k === 'setup'
        ? 'bg-fg/30'
        : 'bg-accent';

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * The menu bar popover: a glance, not a page. What needs you (one line each),
 * each app's downloads and trend, and when the brief was written. Every row
 * opens the right screen in the main window.
 */
export function MenuBarBrief() {
  useAppEvents();
  const q = useDailyBrief();
  const refresh = useRefreshBrief();
  const b = q.data;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void call('menubar.hide', {}).catch(() => undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex h-screen flex-col text-fg">
      <header className="flex shrink-0 items-start gap-2 px-4 pt-3.5 pb-3">
        <span aria-hidden="true" className="mt-0.5 text-accent [&>svg]:size-4">
          <SunriseIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11.5px] font-medium text-fg-muted">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}
          </p>
          <h1 className="mt-0.5 text-[15px] leading-snug font-semibold text-balance">
            {b ? b.headline : 'Your brief'}
          </h1>
        </div>
        <IconButton
          label="Write the brief again now"
          size="sm"
          tipAlign="end"
          onClick={() => refresh.mutate()}
          {...(refresh.isPending ? { 'aria-busy': true } : {})}
        >
          <RefreshIcon />
        </IconButton>
        <IconButton label="Open Daybreak" size="sm" tipAlign="end" onClick={() => openMain(brief)}>
          <OpenWindowIcon />
        </IconButton>
      </header>

      <main className="relative min-h-0 flex-1 overflow-y-auto border-t border-border pb-2">
        {b ? (
          <>
            <Needs tasks={b.top} more={b.more} />
            <WeekRow />
            <Apps apps={b.apps} />
          </>
        ) : q.isError ? (
          <p role="alert" className="px-4 py-10 text-center text-[13px] text-danger">
            Couldn’t read today’s brief.
          </p>
        ) : (
          <div aria-busy="true" aria-label="Loading the brief" className="flex flex-col gap-2 p-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-10 animate-pulse rounded-lg bg-fg/[0.05] motion-reduce:animate-none"
              />
            ))}
          </div>
        )}
      </main>

      {b && <Footer generatedAt={b.generatedAt} />}
    </div>
  );
}

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-[0.06em] text-fg-muted uppercase"
    >
      {children}
    </h2>
  );
}

function Needs({ tasks, more }: { tasks: BriefTask[]; more: number }) {
  const appFor = useAppLookup();
  const needs = tasks.filter((t) => t.kind !== 'setup').length + more;
  return (
    <section aria-labelledby="mb-needs">
      <SectionTitle id="mb-needs">
        Needs you {needs > 0 && <span className="ml-1 font-normal tabular-nums">{needs}</span>}
      </SectionTitle>
      {tasks.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-2 text-[13px] text-fg-muted">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
          Nothing needs you right now.
        </p>
      ) : (
        <ul className="px-1.5">
          {tasks.map((t) => (
            <li key={t.id}>
              <Button
                variant="ghost"
                onClick={() => openMain(navigateFor(t.target))}
                className="h-auto w-full justify-start gap-2.5 px-2.5 py-2 text-left font-normal whitespace-normal text-fg"
              >
                <span
                  aria-hidden="true"
                  className={cn('mt-[7px] size-2 shrink-0 self-start rounded-full', dot(t.kind))}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{t.title}</span>
                  <span className="block truncate text-[12px] text-fg-muted">{t.why}</span>
                </span>
                {t.appId && <PlanAppIcon app={appFor(t.appId)} size={20} />}
              </Button>
            </li>
          ))}
          {more > 0 && (
            <li>
              <Button
                variant="ghost"
                size="sm"
                className="ml-[18px] h-7 px-2 text-[12px] text-accent"
                onClick={() => openMain(brief)}
              >
                {more} more in the brief
              </Button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** Friday to Sunday, once this week's recap exists. */
function WeekRow() {
  const r = useWeeklyRecap().data;
  const [now] = useState(() => Date.now());
  const day = new Date(now).getDay();
  if (!r || ![5, 6, 0].includes(day) || now - r.generatedAt > 3 * 86_400_000) return null;
  return (
    <div className="px-1.5 pt-1">
      <Button
        variant="ghost"
        onClick={() => openMain({ type: 'ui.navigate', view: 'recap' })}
        className="h-auto w-full justify-start gap-2.5 px-2.5 py-2 text-left font-normal whitespace-normal text-fg"
      >
        <span aria-hidden="true" className="text-accent [&>svg]:size-3.5">
          <CalendarIcon />
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px]">
          <span className="font-medium">Your week:</span>{' '}
          <span className="text-fg-muted">{r.headline}</span>
        </span>
      </Button>
    </div>
  );
}

const MOOD: Record<BriefApp['mood'], string> = {
  up: 'text-success',
  down: 'text-danger',
  steady: 'text-fg-muted',
  quiet: 'text-fg-muted',
};

function Apps({ apps }: { apps: BriefApp[] }) {
  const appFor = useAppLookup();
  if (apps.length === 0) return null;
  return (
    <section aria-labelledby="mb-apps">
      <SectionTitle id="mb-apps">Your apps</SectionTitle>
      <ul className="px-1.5">
        {apps.map((a) => (
          <li key={a.appId}>
            <Button
              variant="ghost"
              onClick={() =>
                openMain({ type: 'ui.navigate', view: 'app', appId: a.appId, tab: 'sales' })
              }
              aria-label={`${a.name}. ${a.story}`}
              className="h-auto w-full justify-start gap-2.5 px-2.5 py-1.5 text-left font-normal text-fg"
            >
              <PlanAppIcon app={appFor(a.appId)} size={24} />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{a.name}</span>
              {a.newReviews > 0 && (
                <span className="shrink-0 text-[11.5px] text-fg-muted tabular-nums">
                  {a.newReviews} review{a.newReviews === 1 ? '' : 's'}
                </span>
              )}
              <Spark values={a.trend} />
              <span
                className={cn(
                  'w-9 shrink-0 text-right text-[12.5px] font-semibold tabular-nums',
                  MOOD[a.mood],
                )}
              >
                {a.downloads ? a.downloads.latest.toLocaleString() : '–'}
              </span>
            </Button>
          </li>
        ))}
      </ul>
      <p className="px-4 pt-1 text-[11px] text-fg-muted">
        First-time downloads on the latest reported day, and the last two weeks.
      </p>
    </section>
  );
}

/** 14 days as a tiny line; decorative (the row's label carries the story). */
function Spark({ values }: { values: (number | null)[] }) {
  const have = values.filter((v): v is number => v !== null);
  if (have.length < 2) return <span aria-hidden="true" className="w-12 shrink-0" />;
  const max = Math.max(1, ...have);
  const w = 48;
  const h = 16;
  let d = '';
  values.forEach((v, i) => {
    if (v === null) return;
    const x = (i / (values.length - 1)) * w;
    const y = h - 2 - (v / max) * (h - 4);
    d += `${d && values[i - 1] !== null ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg aria-hidden="true" width={w} height={h} className="shrink-0 overflow-visible">
      <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  );
}

function Footer({ generatedAt }: { generatedAt: number }) {
  const hour = useBriefRules().data?.hour ?? 8;
  const next = new Date(generatedAt);
  next.setHours(hour, 0, 0, 0);
  if (next.getTime() <= generatedAt) next.setDate(next.getDate() + 1);
  return (
    <footer className="flex shrink-0 items-center gap-2 border-t border-border px-4 py-2 text-[11.5px] text-fg-muted">
      <span className="min-w-0 flex-1 truncate">
        Written {time(generatedAt)} · next{' '}
        {next.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
      </span>
      <Button
        variant="secondary"
        size="sm"
        className="h-7 px-2.5 text-[12px]"
        onClick={() => openMain(brief)}
      >
        Open Daybreak
      </Button>
    </footer>
  );
}
