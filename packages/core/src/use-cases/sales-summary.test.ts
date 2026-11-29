import { describe, expect, it } from 'vitest';
import type { SalesMetrics } from '@daybreak/contracts';
import { datesToFetch, dayRange, salesSeries, totalSales } from './sales-summary';

const m = (over: Partial<SalesMetrics> = {}): SalesMetrics => ({
  firstTimeDownloads: 0,
  redownloads: 0,
  updates: 0,
  appRefundUnits: 0,
  inAppPurchaseUnits: 0,
  otherUnits: 0,
  proceeds: [],
  customerSales: [],
  matchedRows: 1,
  unquantifiedAdjustmentRows: 0,
  moneyTotalsComplete: true,
  ...over,
});
const NOW = Date.UTC(2026, 10, 29, 15);

describe('sales summary', () => {
  it('ends ranges yesterday (UTC), oldest first', () => {
    expect(dayRange(3, NOW)).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
    expect(dayRange(2, NOW, 3)).toEqual(['2026-11-25', '2026-11-26']);
  });

  it('keeps missing and unavailable days apart from zero', () => {
    const days = salesSeries(
      ['2026-11-26', '2026-11-27', '2026-11-28'],
      [
        { date: '2026-11-26', status: 'available', raw: m({ firstTimeDownloads: 4 }) },
        { date: '2026-11-27', status: 'unavailable', raw: null },
      ],
    );
    expect(days.map((d) => d.status)).toEqual(['available', 'unavailable', 'missing']);
    expect(totalSales(days)).toMatchObject({ firstTimeDownloads: 4, daysAvailable: 1 });
  });

  it('adds apps on the same day and never mixes currencies', () => {
    const [day] = salesSeries(
      ['2026-11-28'],
      [
        {
          date: '2026-11-28',
          status: 'available',
          raw: m({ firstTimeDownloads: 2, proceeds: [{ currency: 'USD', micros: 690_000 }] }),
        },
        {
          date: '2026-11-28',
          status: 'available',
          raw: m({
            firstTimeDownloads: 3,
            proceeds: [
              { currency: 'USD', micros: 1_390_000 },
              { currency: 'EUR', micros: 500_000 },
            ],
            moneyTotalsComplete: false,
          }),
        },
      ],
    );
    expect(day?.metrics).toMatchObject({
      firstTimeDownloads: 5,
      proceeds: [
        { currency: 'EUR', micros: 500_000 },
        { currency: 'USD', micros: 2_080_000 },
      ],
      moneyTotalsComplete: false,
    });
  });

  it('treats rows that no longer validate as missing', () => {
    const [day] = salesSeries(
      ['2026-11-28'],
      [{ date: '2026-11-28', status: 'available', raw: { nope: 1 } }],
    );
    expect(day?.status).toBe('missing');
  });

  it('refetches new days and recent unpublished ones, not old settled days', () => {
    const dates = dayRange(5, NOW);
    const hour = 3_600_000;
    const fetched = new Map([
      ['2026-11-24', { status: 'available' as const, fetchedAt: NOW - 50 * hour }],
      ['2026-11-25', { status: 'unavailable' as const, fetchedAt: NOW - 5 * hour }],
      ['2026-11-27', { status: 'unavailable' as const, fetchedAt: NOW - 1 * hour }],
      ['2026-11-28', { status: 'unavailable' as const, fetchedAt: NOW - 4 * hour }],
    ]);
    expect(datesToFetch(dates, fetched, NOW)).toEqual(['2026-11-26', '2026-11-28']);
  });
});
