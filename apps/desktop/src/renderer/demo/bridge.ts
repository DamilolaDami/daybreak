/**
 * Mock mode: a stand-in for the preload bridge so the renderer runs in a plain
 * browser with made-up data (for screenshots, the website and design work).
 * Loaded only by demo.html, never by the Electron app. Every reply is parsed
 * with the real output schema, so the fixtures can't drift from the contract.
 */
import {
  contract,
  DEFAULT_REVIEW_PREFERENCES,
  type AppEvent,
  type GrantedFolder,
  type Channel,
  type Input,
  type Output,
  type Result,
} from '@daybreak/contracts';
import { FERNLY, apps } from './apps';
import { fernlyInsights, releaseChat } from './ship';
import { asoImpact, asoPopularity } from './aso-impact';
import { asoMarkets } from './markets';
import { appInfo } from './app-info';
import { activity } from './activity';
import { frameFromUrl, openFromUrl, updateStatus } from './frame';
import { crashList, crashOverview } from './crashes';
import { credentials, subscriptions } from './accounts';
import { dailyBrief, recap, salesOverview, today } from './brief';
import { thread, threads } from './chat';
import { asoFunnel, asoKeywords, asoOverview, salesSummary } from './metrics';
import { reviewWork, reviews } from './reviews';
import { builds, changes, listing, planSummaries, plans, readiness } from './store';
import { NOW, ago, HOUR } from './time';
import { demoApplied } from './ship-pr';

type Plan = Output<'plans.get'>;
type Review = Output<'reviews.detail'>['review'];

type Handlers = { [C in Channel]?: (input: Input<C>) => unknown };

const ok = { ok: true as const };
const [replyPlan] = plans as [Plan, ...Plan[]];
const [firstReview] = reviews as [Review, ...Review[]];
const queued = { queued: 0 };
const applied = new Map<string, Plan>();
/** Code folders linked or unlinked in this session. */
const repos = new Map<string, string | null>();
const plan = (id?: string) =>
  (id && applied.get(id)) || (plans.find((p) => p.id === id) ?? replyPlan);

let demoFolders: GrantedFolder[] = [];

const handlers: Handlers = {
  'app.info': () => ({ version: '0.2.0', platform: 'darwin', dbPath: '(demo)', workerReady: true }),
  'updates.check': () => updateStatus(new URLSearchParams(location.search).get('update')),
  'settings.get': () => ({
    monthlyCapMicros: 20_000_000,
    onboarded: true,
    spentMicros: 0,
    monthStart: ago(20 * 24 * HOUR),
  }),
  'settings.update': () => ({
    monthlyCapMicros: 20_000_000,
    onboarded: true,
    spentMicros: 0,
    monthStart: ago(20 * 24 * HOUR),
  }),
  'app.setTheme': () => ok,
  'app.copyText': () => ok,
  'apps.list': () =>
    apps.map((a) => (repos.has(a.id) ? { ...a, repoPath: repos.get(a.id) ?? null } : a)),
  'apps.setRepo': (i) => {
    repos.set(i.appId, i.repoPath);
    const app = apps.find((a) => a.id === i.appId) ?? apps[0];
    return { ...app, repoPath: i.repoPath };
  },
  'dialog.pickFolder': () => ({ path: '/Users/you/code/kiln' }),
  'folders.list': () => ({ folders: demoFolders }),
  'folders.grant': () => {
    const path = '/Users/you/Documents/Kiln marketing';
    if (!demoFolders.some((f) => f.path === path))
      demoFolders.push({ path, name: 'Kiln marketing', addedAt: Date.now() });
    return { folders: demoFolders, added: path };
  },
  'folders.revoke': ({ path }) => {
    demoFolders = demoFolders.filter((f) => f.path !== path);
    return { folders: demoFolders };
  },
  'credentials.list': () => credentials,
  'brief.daily': () => dailyBrief,
  'brief.refresh': () => dailyBrief,
  'brief.today': () => today,
  'brief.rules': () => ({}),
  'brief.setRules': () => ({}),
  'brief.prepareDrafts': () => ({ queued: false }),
  'recap.latest': () => recap,
  'recap.refresh': () => recap,
  'sales.overview': () => salesOverview,
  'sales.summary': (i) => salesSummary(i.appId, i.days),
  'sales.sync': () => queued,
  'aso.overview': () => asoOverview,
  'aso.funnel': (i) => asoFunnel(i.appId, i.days),
  'aso.keywords': (i) => asoKeywords(i.appId),
  'aso.insights': (i) =>
    i.appId === FERNLY ? fernlyInsights : { audit: null, ideas: [], experiments: [], notes: [] },
  'aso.sync': () => ({ queued: false }),
  'aso.markets': (i) => asoMarkets(i.appId),
  'aso.impact': (i) => asoImpact(i.appId, changes(FERNLY)[0]),
  // ?popularity=off shows the optional Apple Ads setup instead.
  'aso.popularity': (i) =>
    new URLSearchParams(location.search).get('popularity') === 'off'
      ? { connected: false, country: i.country, week: null, terms: [], error: null }
      : asoPopularity(i),
  'crashes.all': () => crashOverview,
  'crashes.list': (i) => crashList(i.appId),
  'crashes.sync': () => queued,
  'sentry.projects': () => [],
  'metrics.subscriptions': (i) => subscriptions(i.appId),
  'reviews.list': (i) => ({
    items: reviews.filter(
      (r) =>
        (!i.appId || r.appId === i.appId) &&
        (!i.status || r.status === i.status) &&
        (!i.category || r.category === i.category) &&
        (!i.store || r.store === i.store) &&
        (!i.minRating || r.rating >= i.minRating) &&
        (!i.maxRating || r.rating <= i.maxRating) &&
        (!i.search || `${r.title} ${r.body}`.toLowerCase().includes(i.search.toLowerCase())),
    ),
    nextCursor: null,
  }),
  'reviews.detail': (i) => ({
    review: reviews.find((r) => r.id === i.reviewId) ?? firstReview,
    work: reviewWork(i.reviewId),
  }),
  'reviews.stats': (i) => {
    const mine = reviews.filter((r) => r.appId === i.appId);
    const histogram = [1, 2, 3, 4, 5].map(
      (s) => mine.filter((r) => r.rating === s).length * 37 + s * s * 20,
    );
    return { count: histogram.reduce((a, b) => a + b, 0), average: 4.6, histogram };
  },
  'reviews.preferences': () => ({ ...DEFAULT_REVIEW_PREFERENCES, engine: 'claude' }),
  'reviews.setPreferences': (i) => i,
  'reviews.processing': () => ({ running: false, processed: reviews.length, error: null }),
  'reviews.draft': (i) => reviewWork(i.reviewId),
  'reviews.ignore': () => ok,
  'reviews.sync': () => queued,
  'reviews.syncState': () =>
    apps.map((a) => ({
      appId: a.id,
      syncing: false,
      lastSyncAt: ago(0.3 * HOUR),
      added: 0,
      updated: 0,
      errors: [],
    })),
  'plans.list': (i) => planSummaries.filter((p) => !i.appId || p.appId === i.appId),
  'plans.get': (i) => plan(i.planId),
  'plans.approve': (i) => {
    const p = demoApplied(plan(i.planId), NOW);
    applied.set(p.id, p);
    return p;
  },
  'plans.discard': (i) => ({ ...plan(i.planId), status: 'discarded' }),
  'plans.setSkipped': (i) => plan(i.planId),
  'changes.list': (i) => changes(i.appId),
  'store.listing': (i) => listing(i.appId),
  'store.builds': (i) => builds(i.appId),
  'release.readiness': (i) => readiness(i.appId),
  'activity.snapshot': () => activity,
  'store.appInfo': () => appInfo,
  'appInfo.propose': () => plans[0],
  'listing.propose': () => plans[0],
  'release.candidates': () => [],
  'store.catalog': () => ({ groups: [] }),
  'screenshots.list': () => ({
    version: null,
    localizations: [],
    locale: null,
    localizationId: null,
    sets: [],
  }),
  // ?chat=release opens the release conversation instead of the review one.
  'chat.list': () =>
    new URLSearchParams(location.search).get('chat') === 'release'
      ? [releaseChat.thread, ...threads]
      : [...threads, releaseChat.thread],
  'chat.get': (i) => (i.threadId === releaseChat.thread.id ? releaseChat : thread),
  'chat.save': () => ok,
  'chat.delete': () => ok,
  'agent.status': () => ({
    engines: [
      {
        engine: 'claude',
        installed: true,
        version: '2.4.0',
        path: '~/.local/bin/claude',
        signedIn: true,
        billing: 'subscription',
        loginCommand: 'claude login',
      },
      {
        engine: 'codex',
        installed: true,
        version: '0.80.0',
        path: '/opt/homebrew/bin/codex',
        signedIn: true,
        billing: 'subscription',
        loginCommand: 'codex login',
      },
    ],
  }),
  'agent.questions': () => ({ turnId: null, questions: [] }),
  'agent.cancel': () => ok,
  'apps.commands': (i) => ({
    commands: [
      {
        id: '00000000-0000-4000-8000-00000000c0d1',
        appId: i.appId,
        label: 'Analyze',
        argv: ['flutter', 'analyze'],
        cwd: '',
        timeoutMinutes: 5,
        mode: 'auto',
        env: {},
        updatedAt: NOW,
      },
      {
        id: '00000000-0000-4000-8000-00000000c0d2',
        appId: i.appId,
        label: 'Build runner',
        argv: ['dart', 'run', 'build_runner', 'build'],
        cwd: '',
        timeoutMinutes: 10,
        mode: 'ask',
        env: { FLUTTER_ENV: 'ci' },
        updatedAt: NOW,
      },
    ],
    suggestions: [
      {
        label: 'Tests',
        argv: ['flutter', 'test'],
        cwd: '',
        timeoutMinutes: 10,
        mode: 'auto',
        source: 'pubspec.yaml',
      },
      {
        label: 'Android lint',
        argv: ['./gradlew', 'lint'],
        cwd: 'android',
        timeoutMinutes: 15,
        mode: 'auto',
        source: 'android/gradlew',
      },
      {
        label: 'fastlane ios beta',
        argv: ['bundle', 'exec', 'fastlane', 'ios', 'beta'],
        cwd: 'ios',
        timeoutMinutes: 30,
        mode: 'ask',
        source: 'ios/fastlane/Fastfile',
      },
    ],
  }),
  'apps.testCommand': () => ({
    testCommand: { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 },
  }),
  'apps.releaseBuilds': () => ({
    builds: {
      app_store: {
        argv: ['flutter', 'build', 'ipa', '--release'],
        cwd: '',
        timeoutMinutes: 45,
        artifact: 'build/ios/ipa',
        copyFiles: [],
      },
      google_play: null,
    },
    suggestions: [
      {
        store: 'google_play',
        build: {
          argv: ['flutter', 'build', 'appbundle', '--release'],
          cwd: '',
          timeoutMinutes: 45,
          artifact: 'build/app/outputs/bundle/release',
          copyFiles: ['android/key.properties'],
        },
        source: 'pubspec.yaml',
      },
    ],
  }),
};

async function invoke<C extends Channel>(channel: C, input: Input<C>): Promise<Result<Output<C>>> {
  const handle = handlers[channel] as ((i: Input<C>) => unknown) | undefined;
  if (!handle) {
    console.info(`[demo] ${channel} isn't part of mock mode`);
    return { ok: false, error: { code: 'UNAVAILABLE', message: 'Not available in the demo' } };
  }
  const parsed = contract[channel].output.safeParse(handle(input));
  if (!parsed.success) {
    console.error(`[demo] ${channel} fixture doesn't match the contract`, parsed.error.issues);
    return {
      ok: false,
      error: { code: 'UNKNOWN', message: `Demo data for ${channel} is invalid` },
    };
  }
  // Safe: parsed with this channel's own output schema just above.
  return { ok: true, data: parsed.data as Output<C> };
}

frameFromUrl();
openFromUrl();

window.daybreak = {
  chrome: { translucent: false, platform: 'darwin' },
  invoke,
  onEvent: (_cb: (e: AppEvent) => void) => () => undefined,
};
