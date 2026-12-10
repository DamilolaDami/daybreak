import { useEffect } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppError, Channel, Input, Output } from '@daybreak/contracts';

export class AppErrorClient extends Error {
  constructor(readonly error: AppError) {
    super(error.message);
  }
}

/** The renderer's only door to the outside world. */
export async function call<C extends Channel>(channel: C, input: Input<C>): Promise<Output<C>> {
  const res = await window.daybreak.invoke(channel, input);
  if (!res.ok) throw new AppErrorClient(res.error);
  return res.data;
}

export const useAppStoreSettings = (appId: string | null) =>
  useQuery({
    queryKey: ['store.appInfo', appId],
    queryFn: () => call('store.appInfo', { appId: appId ?? '' }),
    enabled: appId !== null,
    staleTime: 60_000,
    retry: false,
  });

export const useProposeAppStoreSettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<'appInfo.propose'>) => call('appInfo.propose', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plans.list'] }),
  });
};

export const useAppInfo = () =>
  useQuery({ queryKey: ['app.info'], queryFn: () => call('app.info', {}) });

export const useUpdateStatus = () =>
  useQuery({
    queryKey: ['updates.check'],
    queryFn: () => call('updates.check', {}),
    staleTime: 6 * 60 * 60_000,
    refetchInterval: (query) =>
      query.state.data?.state === 'downloading' ? 1000 : 6 * 60 * 60_000,
    retry: false,
  });
export function useCheckUpdates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call('updates.check', { force: true }),
    onSuccess: (status) => qc.setQueryData(['updates.check'], status),
  });
}
export function useDownloadUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call('updates.download', {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['updates.check'] }),
  });
}
export const useInstallUpdate = () =>
  useMutation({ mutationFn: () => call('updates.install', {}) });

export const useApps = () =>
  useQuery({ queryKey: ['apps.list'], queryFn: () => call('apps.list', {}) });

// Local views depend on the app set. Store/network reads should keep their
// normal freshness policy instead of being refetched in a burst after removal.
const APP_DATA_QUERIES = new Set([
  'apps.list',
  'plans.list',
  'brief.daily',
  'brief.today',
  'recap.latest',
  'sales.summary',
  'sales.overview',
  'reviews.list',
  'reviews.stats',
  'reviews.detail',
  'reviews.processing',
  'reviews.syncState',
  'aso.overview',
  'aso.funnel',
  'aso.keywords',
  'crashes.all',
  'crashes.list',
  'changes.list',
]);

export function useRemoveApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<'apps.remove'>) => call('apps.remove', input),
    onSuccess: (_result, { appId }) => {
      qc.setQueryData<Output<'apps.list'>>(['apps.list'], (old) =>
        old?.filter((app) => app.id !== appId),
      );
      qc.removeQueries({ predicate: (query) => query.queryKey.includes(appId) });
      void qc.invalidateQueries({
        predicate: (query) => APP_DATA_QUERIES.has(String(query.queryKey[0])),
      });
    },
  });
}

export const useAgentStatus = () =>
  useQuery({
    queryKey: ['agent.status'],
    queryFn: () => call('agent.status', {}),
    staleTime: 60_000,
  });

export const useSalesSummary = (
  appId: string,
  days: 7 | 30 | 90,
  store: 'app_store' | 'google_play' = 'app_store',
) =>
  useQuery({
    queryKey: ['sales.summary', appId, days, store],
    queryFn: () => call('sales.summary', { appId, days, store }),
    placeholderData: (prev) => prev,
  });

export const useSalesOverview = () =>
  useQuery({ queryKey: ['sales.overview'], queryFn: () => call('sales.overview', {}) });

/** True while the worker is fetching reports for this key (from sales.* events). */
export const useSalesSyncing = (credentialId: string | null) =>
  useQuery({
    queryKey: ['sales.syncing', credentialId],
    queryFn: () => false,
    enabled: false,
    initialData: false,
  }).data;

export const useSyncSales = () =>
  useMutation({ mutationFn: (appId?: string) => call('sales.sync', appId ? { appId } : {}) });

export const useSetPlayReports = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'credentials.setPlayReports'>) => call('credentials.setPlayReports', i),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['credentials.list'] });
      void qc.invalidateQueries({ queryKey: ['sales.summary'] });
    },
  });
};

export const useSetVendorNumber = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'credentials.setVendorNumber'>) => call('credentials.setVendorNumber', i),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['credentials.list'] });
      void qc.invalidateQueries({ queryKey: ['sales.summary'] });
      void qc.invalidateQueries({ queryKey: ['sales.overview'] });
    },
  });
};

export const useSubscriptionMetrics = (appId: string) =>
  useQuery({
    queryKey: ['metrics.subscriptions', appId],
    queryFn: () => call('metrics.subscriptions', { appId }),
    staleTime: 5 * 60_000,
    retry: false,
  });

export const useConnectRevenueCat = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (secretKey: string) => call('credentials.connectRevenueCat', { secretKey }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['credentials.list'] });
      void qc.invalidateQueries({ queryKey: ['metrics.subscriptions'] });
    },
  });
};

/** Verify and save an Apple Ads key (ADR 0027); the .pem was picked in main. */
/** Link, change or unlink an existing app's code folder (checked for git in the worker). */
export const useSetAppRepo = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<'apps.setRepo'>) => call('apps.setRepo', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['apps.list'] }),
  });
};

export const useConnectAppleAds = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<'credentials.connectAppleAds'>) =>
      call('credentials.connectAppleAds', input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['credentials.list'] });
      void qc.invalidateQueries({ queryKey: ['aso.popularity'] });
    },
  });
};

/** Apple's search popularity for terms (only fetched when there are terms). */
export const useAsoPopularity = (country: string, terms: string[]) =>
  useQuery({
    queryKey: ['aso.popularity', country, [...terms].sort()],
    queryFn: () => call('aso.popularity', { country, terms: terms.slice(0, 100) }),
    enabled: terms.length > 0,
    staleTime: 60 * 60_000,
  });

export const useConnectSentry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<'credentials.connectSentry'>) =>
      call('credentials.connectSentry', input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['credentials.list'] });
      void qc.invalidateQueries({ queryKey: ['crashes.list'] });
      void qc.invalidateQueries({ queryKey: ['sentry.projects'] });
    },
  });
};
export const useSentryProjects = (enabled: boolean) =>
  useQuery({
    queryKey: ['sentry.projects'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => call('sentry.projects', {}),
  });
export const useLinkSentry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (link: Input<'sentry.link'>) => call('sentry.link', link),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['credentials.list'] });
      void qc.invalidateQueries({ queryKey: ['crashes.list'] });
    },
  });
};
export const useCrashes = (appId: string) =>
  useQuery({ queryKey: ['crashes.list', appId], queryFn: () => call('crashes.list', { appId }) });
export const useCrashOverview = () =>
  useQuery({ queryKey: ['crashes.list', 'all'], queryFn: () => call('crashes.all', {}) });
export const useSyncCrashes = () =>
  useMutation({ mutationFn: (appId?: string) => call('crashes.sync', appId ? { appId } : {}) });

/** Drafting state for the brief's replies: set on click, cleared by the worker's event. */
export const useDraftingStatus = () =>
  useQuery<{ running: boolean; error: string | null }>({
    queryKey: ['brief.drafting'],
    queryFn: () => ({ running: false, error: null }),
    staleTime: Infinity,
  });
export const usePrepareDrafts = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call('brief.prepareDrafts', {}),
    onMutate: () => qc.setQueryData(['brief.drafting'], { running: true, error: null }),
    onError: () =>
      qc.setQueryData(['brief.drafting'], { running: false, error: 'Couldn’t start drafting.' }),
  });
};

export const useDailyBrief = () =>
  useQuery({ queryKey: ['brief.daily'], queryFn: () => call('brief.daily', {}) });

export const useRefreshBrief = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call('brief.refresh', {}),
    onSuccess: (b) => qc.setQueryData(['brief.daily'], b),
  });
};

export const useBriefRules = () =>
  useQuery({ queryKey: ['brief.rules'], queryFn: () => call('brief.rules', {}) });

export const useSetBriefRules = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'brief.setRules'>) => call('brief.setRules', i),
    onSuccess: (r) => {
      qc.setQueryData(['brief.rules'], r);
      void qc.invalidateQueries({ queryKey: ['brief.daily'] });
    },
  });
};

export const useSettings = () =>
  useQuery({ queryKey: ['settings.get'], queryFn: () => call('settings.get', {}) });

export const useUpdateSettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'settings.update'>) => call('settings.update', i),
    onSuccess: (v) => qc.setQueryData(['settings.get'], v),
  });
};

export const useCreateApp = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<'apps.create'>) => call('apps.create', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['apps.list'] }),
  });
};

export type ReviewFilters = Omit<Input<'reviews.list'>, 'cursor'>;

/** Paged review list (50 per page), newest first. */
export const useReviews = (filters: ReviewFilters) =>
  useInfiniteQuery({
    queryKey: ['reviews.list', filters],
    queryFn: ({ pageParam }) => call('reviews.list', { ...filters, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

export const useSyncState = () =>
  useQuery({ queryKey: ['reviews.syncState'], queryFn: () => call('reviews.syncState', {}) });

export const useSyncNow = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (appId?: string) => call('reviews.sync', appId ? { appId } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reviews.syncState'] }),
  });
};

export const usePlans = (appId?: string) =>
  useQuery({
    queryKey: ['plans.list', appId ?? null],
    queryFn: () => call('plans.list', appId ? { appId } : {}),
  });

export const usePlan = (planId: string | null) =>
  useQuery({
    queryKey: ['plans.get', planId],
    queryFn: () => call('plans.get', { planId: planId ?? '' }),
    enabled: planId !== null,
  });

/** Approve, retry, discard or edit a plan; every change refreshes plan queries. */
export const usePlanAction = () => {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['plans.list'] });
    void qc.invalidateQueries({ queryKey: ['plans.get'] });
  };
  return {
    approve: useMutation({
      mutationFn: (i: Input<'plans.approve'>) => call('plans.approve', i),
      onSuccess: done,
    }),
    retry: useMutation({
      mutationFn: (planId: string) => call('plans.retry', { planId }),
      onSuccess: done,
    }),
    discard: useMutation({
      mutationFn: (planId: string) => call('plans.discard', { planId }),
      onSuccess: done,
    }),
    setSkipped: useMutation({
      mutationFn: (i: Input<'plans.setSkipped'>) => call('plans.setSkipped', i),
      onSuccess: done,
    }),
    skipFailed: useMutation({
      mutationFn: (i: Input<'plans.skipFailed'>) => call('plans.skipFailed', i),
      onSuccess: done,
    }),
  };
};

export const useListing = (appId: string | null) =>
  useQuery({
    queryKey: ['store.listing', appId],
    queryFn: () => call('store.listing', { appId: appId ?? '' }),
    enabled: appId !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });

export const useReviewStats = (appId: string) =>
  useQuery({ queryKey: ['reviews.stats', appId], queryFn: () => call('reviews.stats', { appId }) });

/** What Apple still needs before the version being prepared can go to review. */
export const useReadiness = (appId: string | null) =>
  useQuery({
    queryKey: ['release.readiness', appId],
    queryFn: () => call('release.readiness', { appId: appId ?? '' }),
    enabled: appId !== null,
    staleTime: 60_000,
    retry: false,
  });

export const useBuilds = (appId: string | null) =>
  useQuery({
    queryKey: ['store.builds', appId],
    queryFn: () => call('store.builds', { appId: appId ?? '' }),
    enabled: appId !== null,
    staleTime: 60_000,
    retry: false,
  });

export const useCatalog = (appId: string | null) =>
  useQuery({
    queryKey: ['store.catalog', appId],
    queryFn: () => call('store.catalog', { appId: appId ?? '' }),
    enabled: appId !== null,
    staleTime: 60_000,
    retry: false,
  });

export const useScreenshots = (appId: string, which: 'next' | 'live', locale: string | null) =>
  useQuery({
    queryKey: ['screenshots.list', appId, which, locale],
    queryFn: () => call('screenshots.list', { appId, which, ...(locale ? { locale } : {}) }),
    placeholderData: (prev) => prev,
  });

export const usePickScreenshots = () =>
  useMutation({ mutationFn: () => call('screenshots.pick', {}) });

/** Draft the screenshot plan; the caller opens it for approval. */
export const useProposeScreenshots = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'screenshots.propose'>) => call('screenshots.propose', i),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plans.list'] }),
  });
};

export const useAsoFunnel = (appId: string, days: 7 | 30 | 90) =>
  useQuery({
    queryKey: ['aso.funnel', appId, days],
    queryFn: () => call('aso.funnel', { appId, days }),
    placeholderData: (prev) => prev,
  });

/** Each recent listing or release change, before vs after (the "Did it work?" section). */
export const useAsoImpact = (appId: string) =>
  useQuery({ queryKey: ['aso.impact', appId], queryFn: () => call('aso.impact', { appId }) });

export const useAsoOverview = () =>
  useQuery({ queryKey: ['aso.overview'], queryFn: () => call('aso.overview', {}) });

export const useAsoInsights = (appId: string) =>
  useQuery({
    queryKey: ['aso.insights', appId],
    queryFn: () => call('aso.insights', { appId }),
    staleTime: 5 * 60_000,
  });

export const useAsoMarkets = (appId: string) =>
  useQuery({
    queryKey: ['aso.markets', appId],
    queryFn: () => call('aso.markets', { appId }),
    staleTime: 10 * 60_000,
  });

export const useAsoKeywords = (appId: string) =>
  useQuery({ queryKey: ['aso.keywords', appId], queryFn: () => call('aso.keywords', { appId }) });

export const useSetKeywords = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'aso.setKeywords'>) => call('aso.setKeywords', i),
    onSuccess: (r, i) => qc.setQueryData(['aso.keywords', i.appId], r),
  });
};

export const useSyncAso = () =>
  useMutation({ mutationFn: (appId: string) => call('aso.sync', { appId }) });

/** Draft the plan that turns on App Store analytics; the caller opens it. */
export const useEnableAnalytics = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (appId: string) => call('aso.enable', { appId }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plans.list'] }),
  });
};

export const useWeeklyRecap = () =>
  useQuery({ queryKey: ['recap.latest'], queryFn: () => call('recap.latest', {}) });

export const useRefreshRecap = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call('recap.refresh', {}),
    onSuccess: (r) => qc.setQueryData(['recap.latest'], r),
  });
};

/** What the user applied to this app's store listing and versions (chart markers). */
export const useAppliedChanges = (appId: string, days: number) =>
  useQuery({
    queryKey: ['changes.list', appId, days],
    queryFn: () => call('changes.list', { appId, days }),
  });

/** Draft the undo of a listing edit; the caller opens it for approval. */
export const useRevertPlan = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => call('plans.revert', { planId }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plans.list'] }),
  });
};

export const useToday = () =>
  useQuery({ queryKey: ['brief.today'], queryFn: () => call('brief.today', {}) });

/** Main pushes events; the UI just invalidates the matching queries. */
export function useAppEvents() {
  const qc = useQueryClient();
  useEffect(
    () =>
      window.daybreak.onEvent((e) => {
        if (e.type === 'apps.changed')
          void qc.invalidateQueries({
            predicate: (query) => APP_DATA_QUERIES.has(String(query.queryKey[0])),
          });
        if (e.type === 'reviews.syncing')
          void qc.invalidateQueries({ queryKey: ['reviews.syncState'] });
        if (e.type === 'reviews.changed') {
          void qc.invalidateQueries({ queryKey: ['release.impact'] });
          void qc.invalidateQueries({ queryKey: ['reviews.list'] });
          void qc.invalidateQueries({ queryKey: ['reviews.detail'] });
          void qc.invalidateQueries({ queryKey: ['reviews.processing'] });
          void qc.invalidateQueries({ queryKey: ['brief.today'] });
        }
        if (e.type === 'reviews.synced') {
          void qc.invalidateQueries({ queryKey: ['release.impact'] });
          void qc.invalidateQueries({ queryKey: ['reviews.detail'] });
          void qc.invalidateQueries({ queryKey: ['reviews.syncState'] });
          void qc.invalidateQueries({ queryKey: ['reviews.list'] });
          void qc.invalidateQueries({ queryKey: ['brief.today'] });
          void qc.invalidateQueries({ queryKey: ['reviews.stats', e.appId] });
        }
        if (e.type === 'brief.ready') void qc.invalidateQueries({ queryKey: ['brief.daily'] });
        if (e.type === 'aso.synced') {
          void qc.invalidateQueries({ queryKey: ['aso.funnel', e.appId] });
          void qc.invalidateQueries({ queryKey: ['aso.keywords', e.appId] });
          void qc.invalidateQueries({ queryKey: ['aso.overview'] });
          void qc.invalidateQueries({ queryKey: ['aso.insights', e.appId] });
          void qc.invalidateQueries({ queryKey: ['aso.impact', e.appId] });
        }
        if (e.type === 'recap.ready') void qc.invalidateQueries({ queryKey: ['recap.latest'] });
        if (e.type === 'store.changed') void qc.invalidateQueries({ queryKey: ['store.builds'] });
        if (e.type === 'sales.syncing') qc.setQueryData(['sales.syncing', e.credentialId], true);
        if (e.type === 'brief.prepared') {
          qc.setQueryData(['brief.drafting'], { running: false, error: e.error });
          void qc.invalidateQueries({ queryKey: ['brief.daily'] });
          void qc.invalidateQueries({ queryKey: ['plans.list'] });
        }
        if (e.type === 'crashes.synced') void qc.invalidateQueries({ queryKey: ['crashes.list'] });
        if (e.type === 'sales.synced') {
          void qc.invalidateQueries({ queryKey: ['release.impact'] });
          qc.setQueryData(['sales.syncing', e.credentialId], false);
          void qc.invalidateQueries({ queryKey: ['sales.summary'] });
          void qc.invalidateQueries({ queryKey: ['sales.overview'] });
        }
        if (e.type === 'plans.changed') {
          void qc.invalidateQueries({ queryKey: ['reviews.detail'] });
          void qc.invalidateQueries({ queryKey: ['plans.list'] });
          void qc.invalidateQueries({ queryKey: ['plans.get', e.planId] });
          void qc.invalidateQueries({ queryKey: ['store.catalog'] });
          void qc.invalidateQueries({ queryKey: ['store.builds'] });
          void qc.invalidateQueries({ queryKey: ['store.listing'] });
          void qc.invalidateQueries({ queryKey: ['store.appInfo'] });
          void qc.invalidateQueries({ queryKey: ['release.readiness'] });
          void qc.invalidateQueries({ queryKey: ['changes.list'] });
          void qc.invalidateQueries({ queryKey: ['aso.impact'] });
          void qc.invalidateQueries({ queryKey: ['screenshots.list'] });
        }
        if (e.type === 'worker.ready') void qc.invalidateQueries();
      }),
    [qc],
  );
}

export const useAnswerQuestion = () =>
  useMutation({
    mutationFn: (input: Input<'agent.answer'>) => call('agent.answer', input),
  });

export const useReviewDetail = (reviewId: string | null) =>
  useQuery({
    queryKey: ['reviews.detail', reviewId],
    queryFn: () => call('reviews.detail', { reviewId: reviewId ?? '' }),
    enabled: reviewId !== null,
  });
export const useReviewPreferences = () =>
  useQuery({ queryKey: ['reviews.preferences'], queryFn: () => call('reviews.preferences', {}) });
export const useReviewProcessing = () =>
  useQuery({
    queryKey: ['reviews.processing'],
    queryFn: () => call('reviews.processing', {}),
    refetchInterval: 3000,
  });
export const useReviewActions = () => {
  const qc = useQueryClient();
  const changed = () => {
    void qc.invalidateQueries({ queryKey: ['reviews.detail'] });
    void qc.invalidateQueries({ queryKey: ['reviews.list'] });
  };
  return {
    draft: useMutation({
      mutationFn: (reviewId: string) => call('reviews.draft', { reviewId }),
      onSuccess: changed,
    }),
    save: useMutation({
      mutationFn: (input: Input<'reviews.saveDraft'>) => call('reviews.saveDraft', input),
      onSuccess: changed,
    }),
    prepare: useMutation({
      mutationFn: (input: Input<'reviews.prepareReply'>) => call('reviews.prepareReply', input),
      onSuccess: changed,
    }),
    ignore: useMutation({
      mutationFn: (input: Input<'reviews.ignore'>) => call('reviews.ignore', input),
      onSuccess: changed,
    }),
    analyze: useMutation({
      mutationFn: (appId?: string) => call('reviews.analyze', appId ? { appId } : {}),
      onSuccess: () => qc.invalidateQueries({ queryKey: ['reviews.processing'] }),
    }),
    preferences: useMutation({
      mutationFn: (input: Input<'reviews.setPreferences'>) => call('reviews.setPreferences', input),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: ['reviews.preferences'] });
        changed();
      },
    }),
  };
};

export const useReleaseImpact = (input: Input<'release.impact'> | null) =>
  useQuery({
    queryKey: ['release.impact', input],
    enabled: input !== null,
    queryFn: () => {
      if (!input) throw new Error('Release date is required');
      return call('release.impact', input);
    },
  });

export const useReleaseCandidates = (input: Input<'release.candidates'>) =>
  useQuery({
    queryKey: ['release.candidates', input],
    queryFn: () => call('release.candidates', input),
  });

export const useCopyText = () =>
  useMutation({ mutationFn: (text: string) => call('app.copyText', { text }) });

// ── Agent memory ─────────────────────────────────────────────────────

export const useMemories = (appId?: string) =>
  useQuery({
    queryKey: ['memory.list', appId ?? 'all'],
    queryFn: () => call('memory.list', appId ? { appId } : {}),
  });

/** Save, edit or delete a note; every list of notes refreshes after. */
function useMemoryMutation<C extends 'memory.save' | 'memory.update' | 'memory.delete'>(
  channel: C,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<C>) => call(channel, i),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['memory.list'] }),
  });
}
export const useSaveMemory = () => useMemoryMutation('memory.save');
export const useUpdateMemory = () => useMemoryMutation('memory.update');
export const useDeleteMemory = () => useMemoryMutation('memory.delete');

// ── Granted folders (ADR 0028) ───────────────────────────────────────

export const useGrantedFolders = () =>
  useQuery({ queryKey: ['folders.list'], queryFn: () => call('folders.list', {}) });

/** Main opens the folder dialog; the list refreshes with whatever it returns. */
export function useGrantFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call('folders.grant', {}),
    onSuccess: ({ folders }) => qc.setQueryData(['folders.list'], { folders }),
  });
}

export function useRevokeFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => call('folders.revoke', { path }),
    onSuccess: (view) => qc.setQueryData(['folders.list'], view),
  });
}

// ── Test commands (fix branches) ─────────────────────────────────────

export const useTestCommand = (appId: string) =>
  useQuery({
    queryKey: ['apps.testCommand', appId],
    queryFn: () => call('apps.testCommand', { appId }),
  });

export const useSetTestCommand = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'apps.setTestCommand'>) => call('apps.setTestCommand', i),
    onSuccess: (r, i) => qc.setQueryData(['apps.testCommand', i.appId], r),
  });
};

/** An app's command list and what its repo suggests (ADR 0022). */
export const useAppCommands = (appId: string) =>
  useQuery({
    queryKey: ['apps.commands', appId],
    queryFn: () => call('apps.commands', { appId }),
  });

/** Add, change or remove a command; only the user does this. */
export const useCommandActions = () => {
  const qc = useQueryClient();
  const done = (_: unknown, i: { appId: string }) =>
    qc.invalidateQueries({ queryKey: ['apps.commands', i.appId] });
  return {
    save: useMutation({
      mutationFn: (i: Input<'apps.saveCommand'>) => call('apps.saveCommand', i),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (i: Input<'apps.removeCommand'>) => call('apps.removeCommand', i),
      onSuccess: done,
    }),
  };
};

/** Scheduled prompts: agent tasks that run on their own and only leave drafts. */
export const useSchedules = () =>
  useQuery({
    queryKey: ['schedules.list'],
    queryFn: () => call('schedules.list', {}),
    // A run finishes on its own; keep "Running…" honest without a push event.
    refetchInterval: 30_000,
  });

export const useScheduleActions = () => {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['schedules.list'] });
  return {
    save: useMutation({
      mutationFn: (i: Input<'schedules.save'>) => call('schedules.save', i),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (i: Input<'schedules.remove'>) => call('schedules.remove', i),
      onSuccess: done,
    }),
    runNow: useMutation({
      mutationFn: (i: Input<'schedules.runNow'>) => call('schedules.runNow', i),
      onSuccess: done,
    }),
  };
};

/** How an app is built for each store, and what its repo suggests (ADR 0023). */
export const useReleaseBuilds = (appId: string) =>
  useQuery({
    queryKey: ['apps.releaseBuilds', appId],
    queryFn: () => call('apps.releaseBuilds', { appId }),
  });

export const useSetReleaseBuild = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: Input<'apps.setReleaseBuild'>) => call('apps.setReleaseBuild', i),
    onSuccess: (_, i) => qc.invalidateQueries({ queryKey: ['apps.releaseBuilds', i.appId] }),
  });
};
