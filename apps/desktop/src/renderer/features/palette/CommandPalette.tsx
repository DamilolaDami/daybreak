import { useActivity, useActivityAction } from '../../lib/activity';
import { chatActionCommands } from '../agent/rich/actions';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog, cn } from '@daybreak/ui';
import { SearchIcon, SparkIcon } from '../../icons';
import { askAgent, useAgent } from '../../lib/agent-store';
import {
  useApps,
  usePlans,
  useReviewActions,
  useReviews,
  useSyncNow,
  useSyncSales,
  useCheckUpdates,
  useDownloadUpdate,
  useInstallUpdate,
  useUpdateStatus,
} from '../../lib/ipc';
import { pendingQuestions, useQuestionUi } from '../agent/question-state';
import { useAppearance } from '../../lib/appearance-store';
import { useUi } from '../../lib/ui-store';
import { buildCommands, search, type Command } from './commands';

/**
 * ⌘K: search every action and run it. A combobox over a listbox: focus stays
 * in the field, arrows move the active option, Enter runs it, Esc closes.
 */
export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const close = useUi((s) => s.closePalette);
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={close}
      labelledBy={titleId}
      // `!` because Dialog's own m-auto and max-h would otherwise win (cn doesn't merge).
      className="mt-[12vh]! mb-auto! h-auto max-h-[min(540px,72vh)]! w-[min(640px,calc(100vw-48px))] flex-col open:flex"
    >
      <h2 id={titleId} className="sr-only">
        Command palette
      </h2>
      {/* Mounted only while open, so every opening starts fresh. */}
      {open && <PaletteBody close={close} />}
    </Dialog>
  );
}

function PaletteBody({ close }: { close: () => void }) {
  const ui = useUi();
  const appearance = useAppearance();
  const activity = useActivity();
  const activityAction = useActivityAction();
  const appsData = useApps().data;
  const plansData = usePlans().data;
  const apps = useMemo(() => appsData ?? [], [appsData]);
  const plans = useMemo(() => plansData ?? [], [plansData]);
  const syncNow = useSyncNow();
  const syncSales = useSyncSales();
  const checkUpdates = useCheckUpdates();
  const downloadUpdate = useDownloadUpdate();
  const installUpdate = useInstallUpdate();
  const updateStatus = useUpdateStatus().data;
  const agent = useAgent();
  const reviewActions = useReviewActions();
  const scopeApp = ui.view === 'app' ? ui.selectedAppId : null;
  const reviewList = useReviews(scopeApp ? { appId: scopeApp } : {});
  const questions = useMemo(
    () =>
      pendingQuestions(agent.messages).map((q) => ({
        id: q.requestId,
        label: q.questions[0]?.question ?? 'Agent question',
      })),
    [agent.messages],
  );
  const reviews = useMemo(
    () =>
      (reviewList.data?.pages ?? [])
        .flatMap((p) => p.items)
        .slice(0, 8)
        .map((r) => ({ id: r.id, label: (r.title || r.body).slice(0, 60) })),
    [reviewList.data],
  );
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const commands = useMemo(
    () =>
      buildCommands({
        apps,
        plans,
        checkUpdates: () => checkUpdates.mutate(),
        downloadUpdate: () => downloadUpdate.mutate(),
        installUpdate: () => installUpdate.mutate(),
        updateReady: updateStatus?.state === 'ready',
        updateVersion:
          updateStatus?.state === 'available' || updateStatus?.state === 'ready'
            ? updateStatus.release.version
            : null,
        chatActions: chatActionCommands(agent.messages, apps, agent.pending),
        go: ui.go,
        openApp: ui.openApp,
        openPlan: ui.openPlan,
        openPlans: ui.openPlans,
        openRecap: ui.openRecap,
        openSettings: ui.openSettings,
        openAddApp: () => ui.openAddApp(),
        openOnboarding: () => ui.setOnboardingOpen(true),
        syncReviews: () => syncNow.mutate(undefined),
        syncSales: () => syncSales.mutate(undefined),
        toggleAgent: agent.toggle,
        newChat: agent.reset,
        toggleSidebar: ui.toggleSidebar,
        setTheme: ui.setTheme,
        setBackground: (background) => appearance.update({ background }),
        setAgentBackground: (agentBackground) => appearance.update({ agentBackground }),
        resetAppearance: () => {
          appearance.reset();
          ui.setTheme('system');
        },
        ask: () => undefined,
        questions,
        answerQuestion: (id) => {
          if (!agent.open) agent.toggle();
          useQuestionUi.getState().open(id);
        },
        agentBusy: agent.pending,
        stopAgent: () => void agent.cancel(),
        reviews,
        openReview: ui.openReview,
        openReviewPreferences: ui.openReviewPreferences,
        analyzeReviews: () => reviewActions.analyze.mutate(scopeApp ?? undefined),
      }),
    [
      apps,
      plans,
      ui,
      appearance,
      syncNow,
      syncSales,
      checkUpdates,
      downloadUpdate,
      installUpdate,
      updateStatus,
      agent,
      questions,
      reviews,
      reviewActions.analyze,
      scopeApp,
    ],
  );

  const activityCommands: Command[] = [
    {
      id: 'activity:refresh',
      group: 'Actions',
      label: 'Refresh activity',
      run: () => {
        ui.go('activity');
        void activity.refetch();
      },
    },
    ...(activity.data?.worker === 'ready' && !activityAction.isPending
      ? [
          ...(activity.data.data?.jobs ?? [])
            .filter((job) => job.canRetry)
            .map((job): Command => ({
              id: `activity:retry:${job.id}`,
              group: 'Actions',
              label: `${job.status === 'done' ? 'Run again' : 'Retry'}: ${job.title}`,
              hint: job.scope ?? undefined,
              run: () => {
                ui.go('activity');
                activityAction.mutate({ jobId: job.id });
              },
            })),
          ...(activity.data.data?.connections ?? [])
            .filter((c) => c.canCheck)
            .flatMap((c): Command[] =>
              c.source === 'store'
                ? []
                : [
                    {
                      id: `activity:check:${c.id}`,
                      group: 'Actions',
                      label: `Check ${c.label}`,
                      run: () => {
                        if (c.source === 'store') return;
                        ui.go('activity');
                        activityAction.mutate({ source: c.source, scopeId: c.scopeId });
                      },
                    },
                  ],
            ),
        ]
      : []),
  ];

  const results = (() => {
    const found = search([...commands, ...activityCommands], query).slice(0, 40);
    const q = query.trim();
    if (!q) return found;
    // Anything typed can go to the agent; it's always the last option.
    const ask: Command = {
      id: 'agent:ask',
      group: 'Agent',
      label: `Ask the agent: “${q}”`,
      run: () => {
        const app = ui.view === 'app' ? apps.find((a) => a.id === ui.selectedAppId) : undefined;
        askAgent(q, {
          view: ui.view === 'app' ? 'App' : ui.view,
          appName: app?.name ?? null,
          appId: app?.id ?? null,
          ...(app ? { tab: ui.appTab } : {}),
        });
      },
    };
    return [...found, ask];
  })();

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    close();
    // Let the dialog close (and restore focus) before the command moves things.
    queueMicrotask(c.run);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    }
  };

  const optionId = (i: number) => `${listId}-${i}`;
  const startsGroup = results.map((c, i) => i === 0 || results[i - 1]?.group !== c.group);

  return (
    <>
      <div data-autofocus className="flex shrink-0 items-center gap-3 border-b border-border px-4">
        <span aria-hidden="true" className="text-fg-muted [&>svg]:size-4">
          <SearchIcon />
        </span>
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results.length ? optionId(active) : undefined}
          aria-autocomplete="list"
          aria-label="Search actions, apps and settings"
          placeholder="Search actions, apps and settings, or ask the agent…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-muted"
        />
        <kbd className="rounded-[5px] border border-border px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
          esc
        </kbd>
      </div>

      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Results"
        className="relative min-h-0 flex-1 overflow-y-auto p-2"
      >
        {results.map((c, i) => {
          const heading = startsGroup[i] ? c.group : null;
          const selected = i === active;
          return (
            <li key={c.id} role="presentation">
              {heading && (
                <p
                  aria-hidden="true"
                  className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-[0.06em] text-fg-muted uppercase first:pt-1"
                >
                  {heading}
                </p>
              )}
              {/* Combobox pattern: keys are handled on the input; options take pointer clicks. */}
              <div
                id={optionId(i)}
                data-index={i}
                role="option"
                aria-selected={selected}
                tabIndex={-1}
                onMouseMove={() => setActive(i)}
                onClick={() => run(c)}
                className={cn(
                  'flex h-10 cursor-default items-center gap-3 rounded-lg px-3 text-[13.5px]',
                  selected ? 'bg-accent/10 text-fg' : 'text-fg/85',
                )}
              >
                {c.group === 'Agent' && (
                  <span aria-hidden="true" className="text-accent [&>svg]:size-3.5">
                    <SparkIcon />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">
                  {c.label}
                  {c.hint && <span className="ml-2 text-fg-muted">{c.hint}</span>}
                </span>
                {c.shortcut && (
                  <kbd className="font-mono text-[11.5px] text-fg-muted">{c.shortcut}</kbd>
                )}
              </div>
            </li>
          );
        })}
        {results.length === 0 && (
          <li role="presentation" className="px-3 py-8 text-center text-[13px] text-fg-muted">
            Type to search.
          </li>
        )}
      </ul>
    </>
  );
}
