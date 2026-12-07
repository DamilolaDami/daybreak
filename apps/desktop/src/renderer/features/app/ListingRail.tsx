import { useId, useState, type ReactNode } from 'react';
import type { App, Listing, ReadinessCheck } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { CheckIcon, ChevronIcon, SparkIcon } from '../../icons';
import { askAgent } from '../../lib/agent-store';
import { useReadiness } from '../../lib/ipc';

const ctx = (app: App) => ({ view: 'App', appName: app.name, appId: app.id, tab: 'overview' });

/** A remembered open/closed flag. Per-viewer convenience, so plain local storage. */
function useCollapsed(key: string | undefined) {
  const read = () => {
    try {
      return key ? localStorage.getItem(`daybreak.collapsed.${key}`) === '1' : false;
    } catch {
      return false;
    }
  };
  const [collapsed, set] = useState(read);
  const toggle = () =>
    set((c) => {
      try {
        if (key) localStorage.setItem(`daybreak.collapsed.${key}`, c ? '0' : '1');
      } catch {
        // Not remembered; still toggles.
      }
      return !c;
    });
  return [collapsed, toggle] as const;
}

/**
 * A quiet card in the rail; every rail block shares this look. With a
 * `collapseKey` the header folds the card down to its title and `summary`.
 */
export function RailCard({
  title,
  aside,
  summary,
  collapseKey,
  children,
}: {
  title: string;
  aside?: ReactNode;
  /** Shown under the title while collapsed (e.g. a progress bar). */
  summary?: ReactNode;
  collapseKey?: string;
  children: ReactNode;
}) {
  const [collapsed, toggle] = useCollapsed(collapseKey);
  const bodyId = useId();
  const head = (
    <>
      <h2 className="min-w-0 truncate text-[13.5px] font-semibold text-fg">{title}</h2>
      {aside && (
        <span className="ml-auto shrink-0 text-[12px] font-normal whitespace-nowrap text-fg-muted">
          {aside}
        </span>
      )}
    </>
  );
  return (
    <section aria-label={title} className="card px-4 py-4">
      {collapseKey ? (
        <Button
          variant="ghost"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          tooltip={collapsed ? `Show ${title.toLowerCase()}` : `Hide ${title.toLowerCase()}`}
          onClick={toggle}
          className={cn(
            '-mx-2 -my-1.5 h-auto w-[calc(100%+16px)] justify-start gap-2 px-2 py-1.5 text-left',
            collapsed ? '' : 'mb-1.5',
          )}
        >
          <span
            aria-hidden="true"
            className={cn('text-fg-muted [&>svg]:size-3.5', collapsed && '-rotate-90')}
          >
            <ChevronIcon />
          </span>
          {head}
        </Button>
      ) : (
        <div className="mb-3 flex items-baseline gap-2">{head}</div>
      )}
      {collapsed ? (
        summary && <div className="mt-2.5">{summary}</div>
      ) : (
        <div id={bodyId} className={collapseKey ? 'mt-1.5' : undefined}>
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * Can this version go to App Review? Apple's checklist, live from App Store
 * Connect, with one button that hands the fixable parts to the agent.
 */
export function ReadinessCard({ app }: { app: App }) {
  const q = useReadiness(app.id);
  const [showDone, setShowDone] = useState(false);
  const r = q.data;

  if (q.isPending) {
    return (
      <RailCard title="Ready for review" collapseKey="readiness">
        <div className="flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-3.5 animate-pulse rounded bg-fg/[0.06] motion-reduce:animate-none"
            />
          ))}
        </div>
      </RailCard>
    );
  }
  if (q.isError || !r) {
    return (
      <RailCard title="Ready for review" collapseKey="readiness">
        <p className="text-[12.5px] leading-5 text-fg-muted">Couldn’t check App Store Connect.</p>
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => void q.refetch()}>
          Try again
        </Button>
      </RailCard>
    );
  }

  if (!r.version) {
    return (
      <RailCard title="Next version" collapseKey="readiness">
        <p className="text-[12.5px] leading-5 text-fg-muted">
          No version is being prepared. The agent can create one, attach a build and fill in the
          listing.
        </p>
        <Button
          size="sm"
          variant="primary"
          className="mt-3 w-full"
          onClick={() =>
            askAgent(
              `Start the next version of ${app.name} and get it ready for App Review.`,
              ctx(app),
            )
          }
        >
          <span aria-hidden="true" className="[&>svg]:size-3.5">
            <SparkIcon />
          </span>
          Start the next version
        </Button>
      </RailCard>
    );
  }

  const checks = r.checks.filter((c) => c.id !== 'version');
  const done = checks.filter((c) => c.status === 'ok');
  const todo = checks.filter((c) => c.status !== 'ok');
  const agentCan = todo.some((c) => c.fix === 'agent');
  const pct = checks.length ? done.length / checks.length : 0;
  const vs = r.version.versionString;
  const bar = (
    <div
      role="progressbar"
      aria-label={`Version ${vs} readiness`}
      aria-valuemin={0}
      aria-valuemax={checks.length}
      aria-valuenow={done.length}
      className="h-1.5 overflow-hidden rounded-full bg-fg/[0.08]"
    >
      <div
        className={cn('h-full rounded-full', r.ready ? 'bg-success' : 'bg-accent')}
        style={{ width: `${Math.max(pct * 100, 4)}%` }}
      />
    </div>
  );

  return (
    <RailCard
      title={r.version.editable ? `Ready for review` : `Version ${vs}`}
      collapseKey="readiness"
      {...(r.version.editable ? { summary: bar } : {})}
      aside={
        <span className="tabular-nums">
          {done.length} of {checks.length}
        </span>
      }
    >
      {!r.version.editable ? (
        <p className="text-[12.5px] leading-5 text-fg-muted">
          {r.checks.find((c) => c.id === 'version')?.detail}
        </p>
      ) : (
        <>
          {bar}
          <p className="mt-2.5 text-[12.5px] leading-5 text-fg-muted">
            {r.ready
              ? `Version ${vs} has everything Apple asks for.`
              : `Version ${vs} needs ${todo.length} more thing${todo.length === 1 ? '' : 's'}.`}
          </p>

          {todo.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2.5">
              {todo.map((c) => (
                <CheckRow key={c.id} check={c} />
              ))}
            </ul>
          )}

          {done.length > 0 && (
            <>
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={showDone}
                className="mt-2 -ml-2 h-7 px-2 text-[12px] text-fg-muted"
                onClick={() => setShowDone((v) => !v)}
              >
                {showDone ? 'Hide' : 'Show'} {done.length} done
              </Button>
              {showDone && (
                <ul className="mt-1 flex flex-col gap-1.5">
                  {done.map((c) => (
                    <CheckRow key={c.id} check={c} />
                  ))}
                </ul>
              )}
            </>
          )}

          <Button
            size="sm"
            variant="primary"
            className="mt-4 w-full"
            onClick={() =>
              askAgent(
                r.ready
                  ? `Submit ${app.name} ${vs} for App Review.`
                  : `Get ${app.name} ${vs} ready for App Review: fill in everything you can in one plan, and tell me what only I can do.`,
                ctx(app),
              )
            }
          >
            <span aria-hidden="true" className="[&>svg]:size-3.5">
              <SparkIcon />
            </span>
            {r.ready ? 'Submit with the agent' : agentCan ? 'Fix with the agent' : 'Ask the agent'}
          </Button>
        </>
      )}
    </RailCard>
  );
}

/** Checks answered by the linked code folder, not App Store Connect. */
const IN_CODE = new Set(['privacyManifest', 'usageStrings']);

function CheckRow({ check: c }: { check: ReadinessCheck }) {
  const ok = c.status === 'ok';
  return (
    <li className="flex items-start gap-2.5 text-[12.5px] leading-[1.4]">
      {ok ? (
        <span aria-hidden="true" className="mt-px text-success [&>svg]:size-3.5">
          <CheckIcon />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            'mt-[5px] size-2 shrink-0 rounded-full',
            c.status === 'missing' ? 'bg-danger' : 'bg-fg/35',
          )}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className={cn('block', ok ? 'text-fg-muted' : 'font-medium')}>
          <span className="sr-only">
            {ok ? 'Done: ' : c.status === 'missing' ? 'Missing: ' : 'Check: '}
          </span>
          {c.label}
        </span>
        {!ok && (
          <span className="block text-fg-muted">
            {c.detail}
            {c.fix === 'user' &&
              (IN_CODE.has(c.id)
                ? ' Only you can do this, in your project.'
                : ' Only you can do this, in App Store Connect.')}
          </span>
        )}
      </span>
    </li>
  );
}

/** Facts about the app, compact. Links open in the browser. */
export function InfoCard({
  app,
  listing: l,
  locale,
}: {
  app: App;
  listing: Listing;
  locale: string | null;
}) {
  const support = (l.next ?? l.live)?.supportUrl ?? null;
  return (
    <RailCard title="Information">
      <dl className="flex flex-col divide-y divide-border text-[12.5px]">
        <Row
          label="Category"
          value={[l.primaryCategory, l.secondaryCategory].filter(Boolean).join(', ') || null}
        />
        <Row label="Live version" value={l.live?.versionString ?? null} />
        <Row label="Language" value={locale} />
        <Row label="Support" value={support} link />
        <Row label="Privacy policy" value={l.privacyPolicyUrl} link />
        <Row label="Bundle ID" value={app.bundleId} mono />
        <Row label="Apple ID" value={app.ascAppId} mono />
      </dl>
    </RailCard>
  );
}

function Row({
  label,
  value,
  mono,
  link,
}: {
  label: string;
  value: string | null;
  mono?: boolean;
  link?: boolean;
}) {
  let shown: ReactNode = value ?? <span className="text-fg-muted">Not set</span>;
  if (value && link) {
    let host = value;
    try {
      host = new URL(value).host;
    } catch {
      // Show it as given.
    }
    shown = (
      <a
        href={value}
        target="_blank"
        rel="noreferrer"
        className="text-accent underline-offset-2 hover:underline"
      >
        {host} ↗
      </a>
    );
  }
  return (
    <div className="flex items-baseline gap-3 py-2 first:pt-0 last:pb-0">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className={cn('ml-auto min-w-0 truncate text-right', mono && 'font-mono text-[11.5px]')}>
        {shown}
      </dd>
    </div>
  );
}
