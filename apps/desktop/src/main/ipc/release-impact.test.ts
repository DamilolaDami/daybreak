import { expect, it, vi } from 'vitest';
import { contract, ReleaseImpactSchema } from '@daybreak/contracts';
import { buildReleaseImpactHandlers } from './release-impact';

function report() {
  const totals = {
    firstTimeDownloads: 0,
    redownloads: 0,
    updates: 0,
    appRefundUnits: 0,
    inAppPurchaseUnits: 0,
    proceeds: [],
    customerSales: [],
    daysAvailable: 0,
    moneyComplete: true,
  };
  const reviews = { count: 0, lowRated: 0, ratingTotal: 0, samples: [] };
  const input = contract['release.impact'].input.parse({
    appId: '11111111-1111-4111-8111-111111111111',
    releasedOn: '2026-11-08',
  });
  return ReleaseImpactSchema.parse({
    input,
    appName: 'Example',
    setup: 'ready',
    status: 'incomplete',
    before: { from: '2026-11-01', to: '2026-11-07', totals, reviews },
    after: { from: '2026-11-08', to: '2026-11-14', totals, reviews },
    downloads: { before: 0, after: 0, change: null, percentBasisPoints: null },
    updates: null,
    refunds: null,
    proceeds: [],
    findings: ['No reports'],
    limitations: ['Not causal proof'],
    hypotheses: [],
    days: [],
    lastSyncedAt: null,
    lastError: null,
    analyzedAt: 1,
  });
}
it('round-trips a report and validates the worker boundary using a fake port', async () => {
  const result = report();
  const worker = {
    call: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () =>
      JSON.parse(JSON.stringify(result)),
    ),
  };
  const handler = buildReleaseImpactHandlers(worker)['release.impact'];
  expect(contract['release.impact'].output.parse(await handler(result.input))).toEqual(result);
  expect(worker.call).toHaveBeenCalledWith('release.impact', result.input);
  worker.call.mockResolvedValueOnce({ ...result, status: 'guess' });
  await expect(handler(result.input)).rejects.toThrow();
});
it('round-trips release candidates and rejects a malformed worker reply', async () => {
  const candidates = [{ version: '2.0', firstSeen: '2026-11-08', source: 'reports', count: 4 }];
  const worker = {
    call: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => candidates),
  };
  const input = contract['release.candidates'].input.parse({
    appId: '11111111-1111-4111-8111-111111111111',
  });
  expect(input.store).toBe('app_store');
  const handler = buildReleaseImpactHandlers(worker)['release.candidates'];
  expect(contract['release.candidates'].output.parse(await handler(input))).toEqual(candidates);
  expect(worker.call).toHaveBeenCalledWith('release.candidates', input);
  worker.call.mockResolvedValueOnce([
    { version: '2.0', firstSeen: 'yesterday', source: 'reports', count: 4 },
  ]);
  await expect(handler(input)).rejects.toThrow();
});
