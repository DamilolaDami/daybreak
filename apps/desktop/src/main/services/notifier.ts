import type {
  App,
  AppEvent,
  AppSettings,
  BriefRules,
  PlanSummary,
  Review,
} from '@daybreak/contracts';

/** Plans that wait on the user: drafts to review, and failures to retry or skip. */
const NEEDS_YOU = new Set<PlanSummary['status']>(['draft', 'partial', 'failed']);
const FINISHED = new Set<PlanSummary['status']>(['succeeded', 'partial', 'failed']);
/** A first import can bring hundreds; that's not "new" to the user. */
const MAX_NEW = 25;
/** Several apps sync in a row; one notification covers the batch. */
const BATCH_MS = 4_000;

export interface Notice {
  title: string;
  body: string;
  /** Where clicking it takes the user. */
  open: Extract<AppEvent, { type: 'ui.navigate' }>;
}

export interface NotifierDeps {
  notify(n: Notice): void;
  setBadge(count: number): void;
  /** True while a Daybreak window has focus: then nothing pops up. */
  focused(): boolean;
  settings(): Promise<AppSettings>;
  /** Mute rules shared with the brief: muted apps and too-short reviews stay silent. */
  rules?(): Promise<BriefRules>;
  listPlans(): Promise<PlanSummary[]>;
  listApps(): Promise<App[]>;
  newReviews(appId: string, limit: number): Promise<Review[]>;
  schedule?(fn: () => void, ms: number): void;
}

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
const snippet = (r: Review) => {
  const t = (r.title ? `${r.title}: ${r.body}` : r.body).replace(/\s+/g, ' ').trim();
  return t.length > 90 ? `${t.slice(0, 89)}…` : t;
};

/**
 * Turns worker events into the Dock badge and native notifications. Review
 * text is shown as-is (it's the user's own data) but never interpreted.
 */
export function makeNotifier(deps: NotifierDeps) {
  const schedule = deps.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
  const lastStatus = new Map<string, PlanSummary['status']>();
  let primed = false;
  let pending = new Map<string, number>();
  let flushing = false;

  async function refreshPlans(changedId?: string) {
    const plans = await deps.listPlans();
    deps.setBadge(plans.filter((p) => NEEDS_YOU.has(p.status)).length);
    const first = !primed;
    primed = true;
    for (const p of plans) {
      const before = lastStatus.get(p.id);
      lastStatus.set(p.id, p.status);
      // Only real transitions out of applying, never on the first look.
      if (first || p.id !== changedId || before === p.status) continue;
      if (!FINISHED.has(p.status) || (before !== 'running' && before !== 'approved')) continue;
      const s = await deps.settings();
      if (!s.notifyPlans || deps.focused()) continue;
      deps.notify({
        title:
          p.status === 'succeeded'
            ? 'Plan applied'
            : p.status === 'partial'
              ? 'Plan partly applied'
              : 'Plan failed',
        body:
          p.status === 'succeeded' ? p.title : `${p.title}. Open it to see what didn’t go through.`,
        open: { type: 'ui.navigate', view: 'plans', planId: p.id },
      });
    }
  }

  async function flushReviews() {
    const batch = pending;
    pending = new Map();
    flushing = false;
    const s = await deps.settings();
    if (!s.notifyReviews || deps.focused()) return;
    const apps = await deps.listApps();
    const rules = await deps.rules?.();
    const now = Date.now();
    const mutedApps = new Set(
      (rules?.mutedApps ?? []).filter((m) => m.until > now).map((m) => m.appId),
    );
    const minWords = rules?.minReviewWords ?? 0;
    const counts = (r: Review) =>
      !mutedApps.has(r.appId) &&
      (minWords === 0 ||
        `${r.title ?? ''} ${r.body}`.trim().split(/\s+/).filter(Boolean).length >= minWords);
    const all = (
      await Promise.all(
        [...batch].map(async ([appId, n]) => (await deps.newReviews(appId, n)).slice(0, n)),
      )
    ).flat();
    const reviews = all.filter(counts);
    if (reviews.length === 0) return;
    const name = (id: string) => apps.find((a) => a.id === id)?.name ?? 'Your app';
    // Lead with the one most worth answering: lowest rating, then newest.
    const lead = [...reviews].sort((a, b) => a.rating - b.rating || b.createdAt - a.createdAt)[0];
    if (!lead) return;
    const appIds = [...new Set(reviews.map((r) => r.appId))];
    deps.notify({
      title:
        reviews.length === 1
          ? `New review for ${name(lead.appId)}`
          : `${reviews.length} new reviews${appIds.length === 1 ? ` for ${name(lead.appId)}` : ''}`,
      body: `${stars(lead.rating)} ${snippet(lead)}`,
      open:
        appIds.length === 1
          ? { type: 'ui.navigate', view: 'app', appId: lead.appId, tab: 'reviews' }
          : { type: 'ui.navigate', view: 'reviews' },
    });
  }

  /** Crash alerts arrive already filtered to what just changed; mute rules still apply. */
  async function crashNotice(e: Extract<AppEvent, { type: 'crashes.synced' }>) {
    const s = await deps.settings();
    if (!s.notifyCrashes || deps.focused() || e.alerts.length === 0) return;
    const now = Date.now();
    const muted = new Set(
      ((await deps.rules?.())?.mutedApps ?? []).filter((m) => m.until > now).map((m) => m.appId),
    );
    const alerts = e.alerts.filter((a) => !muted.has(a.appId));
    const lead = alerts.find((a) => a.signal === 'spike') ?? alerts[0];
    if (!lead) return;
    const apps = await deps.listApps();
    const name = apps.find((a) => a.id === lead.appId)?.name ?? 'Your app';
    const title = lead.title.length > 90 ? `${lead.title.slice(0, 89)}…` : lead.title;
    deps.notify({
      title:
        lead.signal === 'spike'
          ? `A crash is spiking in ${name}`
          : alerts.length > 1
            ? `${alerts.length} new crashes`
            : `New crash in ${name}`,
      body: title,
      open: { type: 'ui.navigate', view: 'crashes', appId: lead.appId },
    });
  }

  /** Builds and App Review. A rejection is shown even while Daybreak is open. */
  async function storeNotice(e: Extract<AppEvent, { type: 'store.changed' }>) {
    const t = e.transition;
    const s = await deps.settings();
    const urgent = t.kind === 'review' && t.to === 'rejected';
    if (!s.notifyStore || (!urgent && deps.focused())) return;
    const app = (await deps.listApps()).find((a) => a.id === t.appId);
    const name = app?.name ?? 'Your app';
    const builds = { type: 'ui.navigate', view: 'app', appId: t.appId, tab: 'builds' } as const;
    if (t.kind === 'build_processed') {
      const label = `${t.version ?? name} (${t.buildNumber})`;
      deps.notify(
        e.planId
          ? {
              title: `Build ${label} is ready`,
              body: `Release plan drafted for ${name}. Review it before anything changes.`,
              open: { type: 'ui.navigate', view: 'plans', planId: e.planId },
            }
          : {
              title: `Build ${label} finished processing`,
              body: `${name} has a new build ready to attach and submit.`,
              open: builds,
            },
      );
      return;
    }
    const v = `${name} ${t.versionString}`;
    const notice: Record<typeof t.to, Notice | null> = {
      waiting: null,
      in_review: { title: `${v} is in review`, body: 'Apple started reviewing it.', open: builds },
      approved: {
        title: `${v} was approved`,
        body: 'App Review approved it. Release it when you’re ready.',
        open: builds,
      },
      live: { title: `${v} is live`, body: 'Approved and on the App Store now.', open: builds },
      rejected: {
        title: `Apple rejected ${v}`,
        body: 'Read App Review’s notes in App Store Connect. It’s at the top of your brief.',
        open: { type: 'ui.navigate', view: 'brief' },
      },
    };
    const n = notice[t.to];
    if (n) deps.notify(n);
  }

  /** A release that looks worse while rolling out. Shown even while Daybreak is open. */
  async function rolloutNotice(e: Extract<AppEvent, { type: 'rollout.alarm' }>) {
    if (!(await deps.settings()).notifyStore) return;
    const name = (await deps.listApps()).find((a) => a.id === e.appId)?.name ?? 'Your app';
    deps.notify({
      title: `${e.store === 'app_store' ? 'Pause' : 'Halt'} the ${name} rollout?`,
      body: `${e.reason}. A plan to stop it is ready to review.`,
      open: { type: 'ui.navigate', view: 'plans', planId: e.planId },
    });
  }

  return {
    /** Call once at startup so the badge is right before anything changes. */
    start: () => refreshPlans(),
    onEvent(e: AppEvent) {
      if (e.type === 'plans.changed') void refreshPlans(e.planId).catch(() => undefined);
      if (e.type === 'worker.ready') void refreshPlans().catch(() => undefined);
      // The morning brief is the one notice worth showing even while Daybreak is open.
      if (e.type === 'brief.ready' && e.notify)
        deps.notify({
          title: e.headline,
          body:
            e.needs === 0
              ? 'Your morning brief is ready. Nothing needs you.'
              : `Your morning brief is ready: ${e.needs} thing${e.needs === 1 ? '' : 's'} for today.`,
          open: { type: 'ui.navigate', view: 'brief' },
        });
      if (e.type === 'store.changed') void storeNotice(e).catch(() => undefined);
      if (e.type === 'rollout.alarm') void rolloutNotice(e).catch(() => undefined);
      if (e.type === 'schedule.finished' && e.status !== 'nothing')
        deps.notify({
          title:
            e.status === 'drafted' ? 'Drafts are ready to review' : 'A scheduled prompt failed',
          body:
            e.status === 'drafted'
              ? `“${e.prompt.slice(0, 80)}” left ${e.planIds.length} plan${e.planIds.length === 1 ? '' : 's'}. Nothing changes until you approve.`
              : `“${e.prompt.slice(0, 80)}” didn’t finish. See Settings → Scheduled prompts.`,
          open:
            e.status === 'drafted'
              ? {
                  type: 'ui.navigate',
                  view: 'plans',
                  ...(e.planIds[0] ? { planId: e.planIds[0] } : {}),
                }
              : { type: 'ui.navigate', view: 'settings' },
        });
      if (e.type === 'recap.ready' && e.notify)
        deps.notify({
          title: e.headline,
          body: 'Your weekly recap is ready: downloads, reviews and what you shipped.',
          open: { type: 'ui.navigate', view: 'recap' },
        });
      if (e.type === 'crashes.synced' && !e.failed) void crashNotice(e).catch(() => undefined);
      if (e.type === 'reviews.synced' && !e.failed && e.added > 0 && e.added <= MAX_NEW) {
        pending.set(e.appId, (pending.get(e.appId) ?? 0) + e.added);
        if (!flushing) {
          flushing = true;
          schedule(() => void flushReviews().catch(() => undefined), BATCH_MS);
        }
      }
    },
  };
}
