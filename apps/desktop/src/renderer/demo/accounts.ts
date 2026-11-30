// Mock mode: connected store keys and RevenueCat numbers.
import type { Output } from '@daybreak/contracts';
import { appName } from './apps';
import { DAY, HOUR, ago } from './time';

export const subscriptions = (appId: string): Output<'metrics.subscriptions'> => ({
  setup: 'ready',
  projectName: appName(appId),
  currency: 'USD',
  metrics: [
    {
      id: 'mrr',
      name: 'MRR',
      description: 'Monthly recurring revenue',
      unit: '$',
      period: 'P0D',
      value: 4820,
      updatedAt: ago(HOUR),
    },
    {
      id: 'active_subscriptions',
      name: 'Active subscriptions',
      description: null,
      unit: null,
      period: 'P0D',
      value: 1093,
      updatedAt: ago(HOUR),
    },
    {
      id: 'active_trials',
      name: 'Active trials',
      description: null,
      unit: null,
      period: 'P0D',
      value: 141,
      updatedAt: ago(HOUR),
    },
    {
      id: 'new_customers',
      name: 'New customers',
      description: 'Last 28 days',
      unit: null,
      period: 'P28D',
      value: 2310,
      updatedAt: ago(HOUR),
    },
  ],
  fetchedAt: ago(HOUR),
});

export const credentials: Output<'credentials.list'> = [
  {
    id: 'demo-asc-key',
    kind: 'asc',
    label: 'Northlight Studio',
    last4: '7QX2',
    detail: 'Key 2X9R47QX2 · Admin',
    addedAt: ago(210 * DAY),
    vendorNumber: '89123456',
    reportsBucket: null,
  },
  {
    id: 'demo-play-key',
    kind: 'play',
    label: 'Northlight Play',
    last4: 'a91c',
    detail: 'daybreak@northlight.iam.gserviceaccount.com',
    addedAt: ago(200 * DAY),
    vendorNumber: null,
    reportsBucket: 'pubsite_prod_rev_0123456789',
  },
  {
    id: 'demo-sentry',
    kind: 'sentry',
    label: 'Sentry · northlight',
    last4: 'f00d',
    detail: 'sentry.io · 3 projects',
    addedAt: ago(90 * DAY),
    vendorNumber: null,
    reportsBucket: null,
  },
  {
    id: 'demo-rc',
    kind: 'revenuecat',
    label: 'RevenueCat',
    last4: 'k9p2',
    detail: '2 projects',
    addedAt: ago(80 * DAY),
    vendorNumber: null,
    reportsBucket: null,
  },
];
