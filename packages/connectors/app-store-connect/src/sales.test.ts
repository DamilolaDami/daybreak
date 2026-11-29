import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { makeSalesReportReader } from './sales-http';
import { SalesReportRequestSchema, summarizeSalesReport } from './sales';

const fixture = await readFile(new URL('./fixtures/sales-summary.tsv', import.meta.url), 'utf8');
const appleValues = await readFile(
  new URL('./fixtures/sales-apple-values.tsv', import.meta.url),
  'utf8',
);
const endpoint = 'https://api.appstoreconnect.apple.com/v1/salesReports';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
const request = { vendorNumber: '12345678', frequency: 'DAILY' as const, reportDate: '2026-11-27' };
const app = { appleId: '123', sku: 'APP-SKU' };
// JWT signing is covered by asc.test.ts; endpoint fixtures exercise the binary transport.
const salesReport = makeSalesReportReader(
  async () => 'fixture-token',
  (...args) => fetch(...args),
);

describe('sales reports', () => {
  it('reads free downloads and updates without currency, leading decimals and trailing empty TSV columns', async () => {
    server.use(
      http.get(endpoint, () =>
        HttpResponse.arrayBuffer(Uint8Array.from(gzipSync(appleValues)).buffer),
      ),
    );
    const report = await salesReport(request);
    if (!report) throw new Error('Expected report');
    expect(await summarizeSalesReport(report, app)).toMatchObject({
      firstTimeDownloads: 25,
      updates: 8,
      inAppPurchaseUnits: 2,
      matchedRows: 3,
      proceeds: [{ currency: 'USD', micros: 1400000 }],
      customerSales: [{ currency: 'USD', micros: 1980000 }],
      moneyTotalsComplete: true,
    });
  });
  it('identifies invalid fields without exposing values, and still refuses nonzero amounts without currency', async () => {
    const missingCurrency = fixture.replace('0.70\t-0.99\tEUR', '0.70\t-0.99\t');
    await expect(summarizeSalesReport(Buffer.from(missingCurrency), app)).rejects.toMatchObject({
      code: 'STORE_REJECTED',
      message:
        'Apple returned unsupported sales report fields: Currency of Proceeds (blank). Report values were not included.',
    });
    const invalidAmount = fixture.replace('0.70\t-0.99', 'sensitive-invalid-value\t-0.99');
    await expect(summarizeSalesReport(Buffer.from(invalidAmount), app)).rejects.toMatchObject({
      code: 'STORE_REJECTED',
      message:
        'Apple returned unsupported sales report fields: Developer Proceeds (invalid format). Report values were not included.',
    });
  });
  it('accepts Apple decimal amounts without a leading zero and trims report fields', async () => {
    const appleFormat = fixture
      .replace('0.70\t-0.99', '.70\t-.99')
      .replace('0.10\t0.20', ' .10 \t .20 ');
    const result = await summarizeSalesReport(Buffer.from(appleFormat), app);
    expect(result.proceeds.find((amount) => amount.currency === 'EUR')?.micros).toBe(-1200000);
    expect(result.customerSales.find((amount) => amount.currency === 'EUR')?.micros).toBe(-1980000);
  });
  it('downloads a gzipped fixture with exact filters and scopes app and IAP rows before aggregation', async () => {
    server.use(
      http.get(endpoint, ({ request: req }) => {
        const url = new URL(req.url);
        expect(url.searchParams.get('filter[vendorNumber]')).toBe('12345678');
        expect(url.searchParams.get('filter[reportDate]')).toBe('2026-11-27');
        expect(url.searchParams.get('filter[frequency]')).toBe('DAILY');
        expect(url.searchParams.get('filter[reportType]')).toBe('SALES');
        expect(url.searchParams.get('filter[reportSubType]')).toBe('SUMMARY');
        expect(url.searchParams.get('filter[version]')).toBe('1_0');
        expect(req.headers.get('Authorization')).toMatch(/^Bearer /);
        return HttpResponse.arrayBuffer(Uint8Array.from(gzipSync(fixture)).buffer, {
          headers: { 'Content-Type': 'application/a-gzip' },
        });
      }),
    );
    const report = await salesReport(request);
    if (!report) throw new Error('Expected a report');
    const result = await summarizeSalesReport(report, app);
    expect(result).toEqual({
      firstTimeDownloads: 10,
      redownloads: 4,
      updates: 8,
      appRefundUnits: 2,
      inAppPurchaseUnits: 4,
      otherUnits: 0,
      matchedRows: 7,
      unquantifiedAdjustmentRows: 0,
      versions: [],
      moneyTotalsComplete: true,
      proceeds: [
        { currency: 'EUR', micros: -1200000 },
        { currency: 'USD', micros: 3980000 },
      ],
      customerSales: [
        { currency: 'EUR', micros: -1980000 },
        { currency: 'GBP', micros: 400000 },
        { currency: 'USD', micros: 5980000 },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(/Other app|Other subscription|Subscription/);
  });

  it('retries only rate limits/server errors, distinguishing no report from zero app activity', async () => {
    let calls = 0;
    server.use(
      http.get(endpoint, () =>
        ++calls === 1
          ? new HttpResponse(null, { status: 429, headers: { 'Retry-After': '0' } })
          : new HttpResponse(null, { status: 404 }),
      ),
    );
    expect(await salesReport(request)).toBeNull();
    expect(calls).toBe(2);
    const result = await summarizeSalesReport(Buffer.from(fixture), {
      appleId: '111',
      sku: 'ABSENT',
    });
    expect(result).toMatchObject({ matchedRows: 0, firstTimeDownloads: 0, proceeds: [] });
  });

  it('returns safe access errors without raw Apple response content and does not retry them', async () => {
    let calls = 0;
    server.use(
      http.get(endpoint, () => {
        calls++;
        return HttpResponse.json(
          { errors: [{ detail: 'sensitive raw content' }] },
          { status: 403 },
        );
      }),
    );
    await expect(salesReport(request)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: expect.stringContaining('Sales and Reports'),
    });
    expect(calls).toBe(1);
  });

  it('rejects malformed reports, fractional units and numeric overflow rather than silently miscounting', async () => {
    await expect(summarizeSalesReport(Buffer.from('bad\tcolumns'), app)).rejects.toMatchObject({
      code: 'STORE_REJECTED',
    });
    await expect(
      summarizeSalesReport(Buffer.from(fixture.replace('10.00', '1.25')), app),
    ).rejects.toMatchObject({ code: 'STORE_REJECTED' });
    await expect(
      summarizeSalesReport(Buffer.from(fixture.replace('10.00', '9007199254740992')), app),
    ).rejects.toMatchObject({ code: 'STORE_REJECTED' });
    await expect(summarizeSalesReport(Uint8Array.from([0x1f, 0x8b, 0]), app)).rejects.toMatchObject(
      { code: 'STORE_REJECTED' },
    );
  });

  it('validates vendor numbers and period shapes before issuing requests', () => {
    expect(SalesReportRequestSchema.safeParse(request).success).toBe(true);
    expect(
      SalesReportRequestSchema.safeParse({ ...request, vendorNumber: 'unknown' }).success,
    ).toBe(false);
    expect(
      SalesReportRequestSchema.safeParse({ ...request, reportDate: '2026-02-30' }).success,
    ).toBe(false);
    expect(
      SalesReportRequestSchema.safeParse({
        ...request,
        frequency: 'MONTHLY',
        reportDate: '2026-11',
      }).success,
    ).toBe(true);
    expect(
      SalesReportRequestSchema.safeParse({ ...request, frequency: 'YEARLY', reportDate: '2026' })
        .success,
    ).toBe(true);
  });
  it('keeps negative refund amounts negative and flags zero-unit adjustments as incomplete', async () => {
    const refund = fixture.replace('-1.00\t1.99', '-1.00\t-1.99');
    const result = await summarizeSalesReport(Buffer.from(refund), app);
    expect(result.proceeds.find((amount) => amount.currency === 'USD')?.micros).toBe(3980000);
    const adjustment = fixture.replace('3.00\t1.99', '0.00\t1.99');
    expect(await summarizeSalesReport(Buffer.from(adjustment), app)).toMatchObject({
      moneyTotalsComplete: false,
      unquantifiedAdjustmentRows: 1,
    });
  });
  it('counts app units per version and ignores unsafe version text and IAP rows', async () => {
    const head = [
      'Apple Identifier',
      'Parent Identifier',
      'Product Type Identifier',
      'Units',
      'Developer Proceeds',
      'Customer Price',
      'Currency of Proceeds',
      'Customer Currency',
      'Version',
    ].join('\t');
    const row = (kind: string, units: string, version: string, id = '123') =>
      [id, '', kind, units, '0', '0', '', '', version].join('\t');
    const tsv = [
      head,
      row('1', '3', '2.1'),
      row('7', '5', '2.1'),
      row('3', '2', '2.0'),
      row('7', '1', '<b>x</b>'),
      row('IA1', '4', '2.1'),
      row('1', '-1', '2.1'),
      row('1', '9', '9.9', '999'),
    ].join('\n');
    const result = await summarizeSalesReport(new TextEncoder().encode(tsv), app);
    expect(result.versions).toEqual([
      { version: '2.1', units: 8 },
      { version: '2.0', units: 2 },
    ]);
  });
});
