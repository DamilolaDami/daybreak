import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { z } from 'zod';
import { appError } from '@daybreak/core';

const unzip = promisify(gunzip);
const date = z.iso.date();
export const SalesReportRequestSchema = z
  .object({
    vendorNumber: z
      .string()
      .trim()
      .regex(
        /^\d{1,20}$/,
        'Use the numeric vendor number from Payments and Financial Reports in App Store Connect',
      ),
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']).default('DAILY'),
    reportDate: z.string(),
  })
  .superRefine((value, ctx) => {
    const valid =
      value.frequency === 'YEARLY'
        ? /^\d{4}$/.test(value.reportDate)
        : value.frequency === 'MONTHLY'
          ? /^\d{4}-(0[1-9]|1[0-2])$/.test(value.reportDate)
          : date.safeParse(value.reportDate).success;
    if (!valid)
      ctx.addIssue({
        code: 'custom',
        path: ['reportDate'],
        message: 'Use YYYY-MM-DD for daily/weekly, YYYY-MM for monthly, YYYY for yearly reports',
      });
  });
export type SalesReportRequest = z.output<typeof SalesReportRequestSchema>;

const integer = z.number().int().safe();
const MoneySchema = z.object({ currency: z.string().regex(/^[A-Z]{3}$/), micros: integer });
export const SalesMetricsSchema = z.object({
  firstTimeDownloads: integer.nonnegative(),
  redownloads: integer.nonnegative(),
  updates: integer.nonnegative(),
  appRefundUnits: integer.nonnegative(),
  inAppPurchaseUnits: integer,
  otherUnits: integer,
  proceeds: z.array(MoneySchema),
  customerSales: z.array(MoneySchema),
  matchedRows: integer.nonnegative(),
  unquantifiedAdjustmentRows: integer.nonnegative(),
  moneyTotalsComplete: z.boolean(),
  /** App units (downloads, redownloads, updates) per app version, for finding release days. */
  versions: z.array(z.object({ version: z.string(), units: integer.nonnegative() })).max(50),
});

/** Version strings are shown in the UI, so only plain version-like text is kept. */
const VERSION = /^[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/;

const decimal = z
  .string()
  .trim()
  .regex(/^-?(?:\d+(?:\.\d{1,6})?|\.\d{1,6})$/);
const currency = z
  .string()
  .trim()
  .regex(/^(?:[A-Z]{3})?$/);
const RowFields = z.object({
  'Apple Identifier': z.string().trim().regex(/^\d+$/),
  'Parent Identifier': z.string().trim(),
  'Product Type Identifier': z.string().trim().min(1),
  Units: z
    .string()
    .trim()
    .regex(/^-?\d+(?:\.0{1,2})?$/),
  'Developer Proceeds': decimal,
  'Customer Price': decimal,
  'Currency of Proceeds': currency,
  'Customer Currency': currency,
});
const RowSchema = RowFields.superRefine((row, ctx) => {
  // Free downloads and updates can omit currency. Nonzero money must still have a unit.
  for (const [amount, denomination] of [
    ['Developer Proceeds', 'Currency of Proceeds'],
    ['Customer Price', 'Customer Currency'],
  ] as const) {
    if (!row[denomination] && decimal.safeParse(row[amount]).success && micros(row[amount]) !== 0n)
      ctx.addIssue({
        code: 'custom',
        path: [denomination],
        message: 'Currency is required for a nonzero amount',
      });
  }
});
const firstDownloads = new Set(['1', '1F', '1T', '1E', '1EP', '1EU', 'F1']);
const redownloads = new Set(['3', '3F']);
const updates = new Set(['7', '7F', '7T', 'F7']);
const purchases = new Set(['IA1', 'IA1-M', 'FI1', 'IA9', 'IA9-M', 'IAY', 'IAY-M']);

function micros(value: string): bigint {
  const negative = value.startsWith('-');
  const [whole = '', fraction = ''] = value.replace(/^-/, '').split('.');
  const result = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  return negative ? -result : result;
}
function safeNumber(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result))
    throw appError('STORE_REJECTED', 'Sales report totals exceed the supported numeric range.');
  return result;
}

/** Filter the vendor-wide file before exposing any rows to the agent. Never match app titles. */
export async function summarizeSalesReport(
  bytes: Uint8Array,
  app: { appleId: string; sku: string },
) {
  if (!app.appleId || !app.sku)
    throw appError('INVALID_INPUT', 'An Apple app id and SKU are required to scope sales reports.');
  let text: string;
  try {
    const raw =
      bytes[0] === 0x1f && bytes[1] === 0x8b
        ? await unzip(bytes, { maxOutputLength: 24 * 1024 * 1024 })
        : bytes;
    text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    throw appError('STORE_REJECTED', 'Apple returned an unreadable sales report.');
  }
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const headers =
    lines
      .shift()
      ?.split('\t')
      .map((header) => header.trim()) ?? [];
  if (
    new Set(headers).size !== headers.length ||
    !Object.keys(RowFields.shape).every((key) => headers.includes(key))
  )
    throw appError('STORE_REJECTED', 'Apple returned an unexpected sales report format.');
  const totals = {
    firstTimeDownloads: 0n,
    redownloads: 0n,
    updates: 0n,
    appRefundUnits: 0n,
    inAppPurchaseUnits: 0n,
    otherUnits: 0n,
  };
  const proceeds = new Map<string, bigint>();
  const sales = new Map<string, bigint>();
  const versions = new Map<string, bigint>();
  let matchedRows = 0;
  let unquantifiedAdjustmentRows = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    const fields = line.split('\t');
    if (fields.length !== headers.length)
      throw appError('STORE_REJECTED', 'Apple returned a malformed sales report row.');
    const row = Object.fromEntries(headers.map((header, i) => [header, fields[i]?.trim()]));
    if (row['Apple Identifier'] !== app.appleId && row['Parent Identifier'] !== app.sku) continue;
    const parsed = RowSchema.safeParse(row);
    if (!parsed.success) {
      const invalidFields = [
        ...new Set(
          parsed.error.issues.map((issue) => {
            const field = String(issue.path[0]);
            return `${field} (${row[field] ? 'invalid format' : 'blank'})`;
          }),
        ),
      ];
      throw appError(
        'STORE_REJECTED',
        `Apple returned unsupported sales report fields: ${invalidFields.join(', ')}. Report values were not included.`,
      );
    }
    const r = parsed.data;
    const units = BigInt(r.Units.split('.')[0] ?? '');
    const kind = r['Product Type Identifier'];
    if (firstDownloads.has(kind)) {
      if (units < 0n) totals.appRefundUnits -= units;
      else totals.firstTimeDownloads += units;
    } else if (redownloads.has(kind)) totals.redownloads += units > 0n ? units : 0n;
    else if (updates.has(kind)) totals.updates += units > 0n ? units : 0n;
    else if (purchases.has(kind)) totals.inAppPurchaseUnits += units;
    else totals.otherUnits += units;
    const version = row.Version ?? '';
    const appUnit = firstDownloads.has(kind) || redownloads.has(kind) || updates.has(kind);
    if (appUnit && units > 0n && VERSION.test(version))
      versions.set(version, (versions.get(version) ?? 0n) + units);
    const currency = r['Currency of Proceeds'];
    const perUnit = micros(r['Developer Proceeds']);
    const signedProceeds = units < 0n && perUnit < 0n ? -perUnit : perUnit;
    if (currency) proceeds.set(currency, (proceeds.get(currency) ?? 0n) + signedProceeds * units);
    const customerCurrency = r['Customer Currency'];
    // Refund price signs vary by report: the signed units determine the transaction direction.
    const price = micros(r['Customer Price']);
    if (units === 0n && (perUnit !== 0n || price !== 0n)) unquantifiedAdjustmentRows++;
    if (customerCurrency)
      sales.set(
        customerCurrency,
        (sales.get(customerCurrency) ?? 0n) + (price < 0n ? -price : price) * units,
      );
    matchedRows++;
  }
  const money = (values: Map<string, bigint>) =>
    [...values]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, amount]) => ({ currency, micros: safeNumber(amount) }));
  return SalesMetricsSchema.parse({
    ...Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, safeNumber(value)])),
    proceeds: money(proceeds),
    customerSales: money(sales),
    matchedRows,
    unquantifiedAdjustmentRows,
    moneyTotalsComplete: unquantifiedAdjustmentRows === 0,
    versions: [...versions]
      .sort(([, a], [, b]) => (a === b ? 0 : a > b ? -1 : 1))
      .slice(0, 50)
      .map(([version, units]) => ({ version, units: safeNumber(units) })),
  });
}
