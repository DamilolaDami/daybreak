import { salesHistoryCard } from './chat-data-cards';
import { z } from 'zod';
import { defineTool } from '@daybreak/agent';
import {
  VendorNumberSchema,
  SalesSummarySchema,
  type App,
  type ChatCard,
  type SalesSummary,
  type SubscriptionMetrics,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import {
  SalesReportRequestSchema,
  summarizeSalesReport,
  type createAscClient,
} from '@daybreak/connector-app-store-connect';

interface MetricsToolDeps {
  present?(card: ChatCard, turnId?: string | null): void;
  currentTurn?(): string | null;
  listApps(): Promise<App[]>;
  /** The vendor number saved on an App Store key in Settings, if any. */
  savedVendorNumber(credentialId: string): Promise<string | null>;
  /** Synced daily history (worker read). */
  salesSummary(appId: string, days: 7 | 30 | 90): Promise<SalesSummary>;
  /** RevenueCat project metrics for the project containing this app. */
  subscriptionMetrics(appId: string): Promise<SubscriptionMetrics>;
  salesClientFor(
    credentialId: string,
  ): Promise<Pick<ReturnType<typeof createAscClient>, 'listApps' | 'salesReport'>>;
}

/** Same period rules as the report request, with the vendor number optional. */
const MetricsInput = z
  .object({
    appId: z.string().min(1).describe('Daybreak app id from list_apps'),
    vendorNumber: VendorNumberSchema.optional().describe(
      'Only if the user gave one; otherwise the number saved in Settings is used',
    ),
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']).default('DAILY'),
    reportDate: z.string(),
  })
  .superRefine((v, ctx) => {
    const r = SalesReportRequestSchema.safeParse({ ...v, vendorNumber: v.vendorNumber ?? '0' });
    if (!r.success) for (const issue of r.error.issues) ctx.addIssue({ ...issue, code: 'custom' });
  });

export function buildMetricsTools(deps: MetricsToolDeps) {
  return [
    defineTool({
      name: 'get_sales_metrics',
      title: 'Reading sales and downloads',
      description:
        'Read live App Store sales/download metrics for one connected app and report period. Includes first-time downloads, redownloads, updates, app refund units, net in-app purchase units, estimated developer proceeds and customer sales, separated by currency in integer micros (divide by 1,000,000 for currency units). Uses the vendor number saved in Settings → Store keys; if none is saved, ask_user for it (Payments and Financial Reports), never guess. For trends over the last 7/30/90 days prefer get_sales_history. reportDate: YYYY-MM-DD for DAILY or WEEKLY (week ending Sunday), YYYY-MM for MONTHLY, YYYY for YEARLY. Reports may not be available yet; unavailable is not zero. Google Play is not supported yet. Read-only, no store changes.',
      readOnly: true,
      input: MetricsInput,
      run: async ({ appId, vendorNumber: given, frequency, reportDate }) => {
        const app = (await deps.listApps()).find((candidate) => candidate.id === appId);
        if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
        if (!app.ascAppId || !app.ascCredentialId)
          throw appError(
            'INVALID_INPUT',
            'Sales metrics currently require an app connected to App Store Connect. Google Play metrics are not available yet.',
          );
        const vendorNumber = given ?? (await deps.savedVendorNumber(app.ascCredentialId));
        if (!vendorNumber)
          throw appError(
            'INVALID_INPUT',
            'No vendor number is saved for this App Store key. Ask the user for it with ask_user, or have them add it in Settings → Store keys.',
          );
        const request = SalesReportRequestSchema.parse({ vendorNumber, frequency, reportDate });
        const client = await deps.salesClientFor(app.ascCredentialId);
        const storeApp = (await client.listApps()).find(
          (candidate) => candidate.id === app.ascAppId,
        );
        if (!storeApp?.sku)
          throw appError(
            'FORBIDDEN',
            'Apple did not return this app and its SKU for the connected key. Check app access.',
          );
        const report = await client.salesReport(request);
        return {
          appId,
          source: 'App Store Connect Sales and Trends / SALES SUMMARY 1_0',
          frequency: request.frequency,
          reportDate: request.reportDate,
          fetchedAt: Date.now(),
          status: report === null ? 'unavailable' : 'available',
          metrics:
            report === null
              ? null
              : await summarizeSalesReport(report, { appleId: app.ascAppId, sku: storeApp.sku }),
          notes: [
            'Apple report periods and reporting timezone apply; data is not real-time.',
            'Proceeds are estimates, not settled payouts. Customer sales include applicable taxes; currencies are never combined.',
            'If moneyTotalsComplete is false, zero-unit adjustments could not be valued; do not present the monetary totals as complete.',
            'First-time downloads exclude redownloads, updates, bundles and refunds. In-app purchase units are net transaction units, not active subscribers or MRR.',
            ...(report === null
              ? [
                  'Apple returned no report for this vendor and period. It may not be published, may have no reportable activity, or the vendor/period may be incorrect. Do not treat this as zero sales.',
                ]
              : []),
          ],
        };
      },
    }),
    defineTool({
      name: 'get_sales_history',
      title: 'Reading sales history',
      description:
        'Daily App Store downloads and estimated proceeds for one app over the last 7, 30 or 90 days, from reports Daybreak syncs in the background, plus totals for the period before for comparison. Fast and needs no vendor number input. Money is per currency in integer micros (divide by 1,000,000). Days marked unavailable or missing have no data; they are not zero. Read-only.',
      readOnly: true,
      input: z.object({
        appId: z.string().min(1).describe('Daybreak app id from list_apps'),
        days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
      }),
      run: async ({ appId, days }) => {
        const turnId = deps.currentTurn?.();
        const s = SalesSummarySchema.parse(await deps.salesSummary(appId, days));
        if (deps.present && turnId !== null) deps.present(salesHistoryCard(appId, s), turnId);
        const notes = {
          no_app_store:
            'This app isn’t connected to App Store Connect; Google Play sales aren’t supported yet.',
          needs_vendor:
            'No vendor number is saved, so nothing has synced. Ask the user to add it in Settings → Store keys, or call get_sales_metrics with one they give you.',
          needs_bucket:
            'No Google Play reports bucket is saved, so Play installs haven’t synced. Ask the user to add it in Settings → Store keys.',
          ready: null,
        }[s.setup];
        return {
          ...s,
          days: s.days.map((d) =>
            d.metrics
              ? {
                  date: d.date,
                  status: d.status,
                  firstTimeDownloads: d.metrics.firstTimeDownloads,
                  redownloads: d.metrics.redownloads,
                  updates: d.metrics.updates,
                  appRefundUnits: d.metrics.appRefundUnits,
                  inAppPurchaseUnits: d.metrics.inAppPurchaseUnits,
                  proceeds: d.metrics.proceeds,
                }
              : { date: d.date, status: d.status },
          ),
          notes: [
            ...(notes ? [notes] : []),
            'Report days follow Apple’s reporting day; yesterday may not be published yet.',
            'Proceeds are estimates, not payouts. Never combine currencies.',
          ],
        };
      },
    }),
    defineTool({
      name: 'get_subscription_metrics',
      title: 'Reading subscription metrics',
      description:
        'RevenueCat headline metrics for the project an app belongs to: MRR, active subscriptions, active trials, revenue (last 28 days), new customers and active users. Project-wide (all platforms in that RevenueCat project), not per store. Money is in the reported currency as a plain number. Read-only. If setup is no_key, suggest connecting RevenueCat in Settings → Store keys; never ask for the key in chat.',
      readOnly: true,
      input: z.object({ appId: z.string().min(1).describe('Daybreak app id from list_apps') }),
      run: async ({ appId }) => {
        const m = await deps.subscriptionMetrics(appId);
        return {
          ...m,
          notes: [
            'Metrics cover the whole RevenueCat project, which may include several platforms.',
            'MRR and revenue are RevenueCat’s figures and may differ from Apple’s sales reports.',
          ],
        };
      },
    }),
  ];
}
