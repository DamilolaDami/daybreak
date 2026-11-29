import type { Plan } from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';

export const ASO_STEP = { enableAnalytics: 'asc.analytics.enable' } as const;

/**
 * One step: ask Apple to start producing App Store analytics reports for an
 * app. It changes nothing users see, but it is still a write to App Store
 * Connect, so it goes through a plan like any other.
 */
export function buildAnalyticsPlan(input: {
  appId: string;
  appName: string;
  ascAppId: string;
  /** Apple already has an active request, so applying does nothing. */
  alreadyOn: boolean;
}): Plan {
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'analytics',
    title: `Turn on App Store analytics for ${input.appName}`,
    goal: 'See impressions, product page views and downloads by traffic source',
  });
  plan.add({
    kind: ASO_STEP.enableAnalytics,
    input: { ascAppId: input.ascAppId },
    change: input.alreadyOn ? 'unchanged' : 'create',
    group: 'App Store Connect analytics',
    title: input.alreadyOn
      ? 'Analytics reports are already on'
      : 'Request ongoing analytics reports',
    detail: input.alreadyOn
      ? 'Nothing to change.'
      : 'Apple prepares the first daily reports within 1–2 days. Needs an App Store Connect key with the Admin role. Nothing on your listing changes.',
  });
  return plan.finalize();
}
