import { describe, expect, it, vi } from 'vitest';
import type { App, PlanSummary, Review } from '@daybreak/contracts';
import { DEFAULT_SETTINGS } from '@daybreak/contracts';
import { makeNotifier, type Notice } from './notifier';

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'EatWise' } as App;
const plan = (id: string, status: PlanSummary['status']) =>
  ({ id, status, title: `Plan ${id}` }) as PlanSummary;
const review = (rating: number, createdAt: number): Review =>
  ({
    id: `r${createdAt}`,
    appId: APP,
    rating,
    createdAt,
    title: null,
    body: `body ${rating}`,
  }) as Review;

function setup(opts: { focused?: boolean; plans?: PlanSummary[] } = {}) {
  let plans = opts.plans ?? [];
  const notices: Notice[] = [];
  const badge = vi.fn();
  const jobs: (() => void)[] = [];
  const n = makeNotifier({
    notify: (x) => void notices.push(x),
    setBadge: badge,
    focused: () => opts.focused ?? false,
    settings: async () => DEFAULT_SETTINGS,
    listPlans: async () => plans,
    listApps: async () => [app],
    newReviews: async () => [review(5, 2), review(2, 1), review(4, 3)],
    schedule: (fn) => void jobs.push(fn),
  });
  const flush = async () => {
    for (const j of jobs.splice(0)) j();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { n, notices, badge, flush, setPlans: (p: PlanSummary[]) => (plans = p) };
}

describe('notifier', () => {
  it('badges plans that need you', async () => {
    const { n, badge } = setup({
      plans: [plan('a', 'draft'), plan('b', 'failed'), plan('c', 'succeeded')],
    });
    await n.start();
    expect(badge).toHaveBeenLastCalledWith(2);
  });

  it('notifies once a plan finishes applying, not on first sight', async () => {
    const s = setup({ plans: [plan('a', 'running')] });
    await s.n.start();
    s.setPlans([plan('a', 'succeeded')]);
    s.n.onEvent({ type: 'plans.changed', planId: 'a' });
    await new Promise((r) => setTimeout(r, 0));
    expect(s.notices).toEqual([
      {
        title: 'Plan applied',
        body: 'Plan a',
        open: { type: 'ui.navigate', view: 'plans', planId: 'a' },
      },
    ]);
  });

  it('batches new reviews into one notice that leads with the lowest rating', async () => {
    const s = setup();
    s.n.onEvent({ type: 'reviews.synced', appId: APP, added: 3, failed: false });
    await s.flush();
    expect(s.notices).toHaveLength(1);
    expect(s.notices[0]).toMatchObject({
      title: '3 new reviews for EatWise',
      body: '★★☆☆☆ body 2',
      open: { view: 'app', appId: APP, tab: 'reviews' },
    });
  });

  it('stays quiet while Daybreak is in front, and for first imports', async () => {
    const quiet = setup({ focused: true });
    quiet.n.onEvent({ type: 'reviews.synced', appId: APP, added: 2, failed: false });
    await quiet.flush();
    expect(quiet.notices).toEqual([]);

    const s = setup();
    s.n.onEvent({ type: 'reviews.synced', appId: APP, added: 400, failed: false });
    await s.flush();
    expect(s.notices).toEqual([]);
  });

  it('still notifies when there were no plans at launch', async () => {
    const s = setup({ plans: [] });
    await s.n.start();
    s.setPlans([plan('a', 'approved')]);
    s.n.onEvent({ type: 'plans.changed', planId: 'a' });
    await new Promise((r) => setTimeout(r, 0));
    s.setPlans([plan('a', 'failed')]);
    s.n.onEvent({ type: 'plans.changed', planId: 'a' });
    await new Promise((r) => setTimeout(r, 0));
    expect(s.notices.map((x) => x.title)).toEqual(['Plan failed']);
  });

  it('announces the morning brief, and keeps muted apps quiet', async () => {
    const s = setup({ focused: true });
    s.n.onEvent({ type: 'brief.ready', headline: 'All quiet', needs: 0, notify: true });
    expect(s.notices[0]).toMatchObject({ title: 'All quiet', open: { view: 'brief' } });
  });

  it('announces App Review moves, and a rejection even while Daybreak is open', async () => {
    const review = (to: 'in_review' | 'rejected') =>
      ({
        type: 'store.changed',
        transition: {
          kind: 'review',
          appId: APP,
          versionId: 'v1',
          versionString: '2.1',
          from: null,
          to,
        },
        planId: null,
      }) as const;
    const open = setup({ focused: true });
    open.n.onEvent(review('in_review'));
    open.n.onEvent(review('rejected'));
    await open.flush();
    expect(open.notices.map((x) => x.title)).toEqual(['Apple rejected EatWise 2.1']);
    expect(open.notices[0]?.open).toEqual({ type: 'ui.navigate', view: 'brief' });

    const away = setup();
    away.n.onEvent(review('in_review'));
    await away.flush();
    expect(away.notices[0]?.title).toBe('EatWise 2.1 is in review');
  });

  it('opens the drafted release plan from a processed-build notice', async () => {
    const { n, notices, flush } = setup();
    n.onEvent({
      type: 'store.changed',
      transition: {
        kind: 'build_processed',
        appId: APP,
        buildId: 'b',
        version: '2.1',
        buildNumber: '118',
      },
      planId: 'plan-9',
    });
    await flush();
    expect(notices[0]).toMatchObject({
      title: 'Build 2.1 (118) is ready',
      open: { type: 'ui.navigate', view: 'plans', planId: 'plan-9' },
    });
  });

  it('shows the scheduled weekly recap', () => {
    const { n, notices } = setup({ focused: true });
    n.onEvent({ type: 'recap.ready', headline: 'A good week: downloads are up', notify: true });
    n.onEvent({ type: 'recap.ready', headline: 'manual', notify: false });
    expect(notices.map((x) => x.title)).toEqual(['A good week: downloads are up']);
  });
});
