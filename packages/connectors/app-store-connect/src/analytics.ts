import { createHash } from 'node:crypto';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { appError } from '@daybreak/core';
import { bool, parse, q, str } from './release-shared';
import type { AscHttp } from './subscriptions';

/**
 * App Store Connect Analytics Reports: impressions, product page views and
 * taps by traffic source. Apple starts producing them only after an ONGOING
 * report request exists (Admin role), and the first reports take 1–2 days.
 * https://developer.apple.com/documentation/appstoreconnectapi/analytics
 */

const unzip = promisify(gunzip);
const MAX_SEGMENT_BYTES = 50 * 1024 * 1024;
const ENGAGEMENT = 'APP_STORE_ENGAGEMENT';

export interface AnalyticsRequest {
  id: string;
  stopped: boolean;
}

/** The app's ONGOING report request, if one exists. */
export async function findAnalyticsRequest(
  http: AscHttp,
  ascAppId: string,
): Promise<AnalyticsRequest | null> {
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/analyticsReportRequests`, {
        'filter[accessType]': 'ONGOING',
        'fields[analyticsReportRequests]': 'accessType,stoppedDueToInactivity',
        limit: 10,
      }),
    ),
  );
  const all = d.data.map((r) => ({
    id: r.id,
    stopped: bool(r, 'stoppedDueToInactivity') ?? false,
  }));
  return all.find((r) => !r.stopped) ?? all[0] ?? null;
}

/** Plan executor: ask Apple to start producing analytics reports. Idempotent. */
export async function enableAnalytics(
  http: AscHttp,
  input: { ascAppId: string },
): Promise<{ changed: boolean }> {
  const existing = await findAnalyticsRequest(http, input.ascAppId);
  if (existing && !existing.stopped) return { changed: false };
  await http.post('/v1/analyticsReportRequests', {
    data: {
      type: 'analyticsReportRequests',
      attributes: { accessType: 'ONGOING' },
      relationships: { app: { data: { type: 'apps', id: input.ascAppId } } },
    },
  });
  return { changed: true };
}

export interface ReportInstance {
  id: string;
  processingDate: string;
}

/** Daily instances of the Discovery and Engagement report, newest first. */
export async function engagementInstances(
  http: AscHttp,
  requestId: string,
): Promise<ReportInstance[]> {
  const reports = parse(
    await http.get(
      q(`/v1/analyticsReportRequests/${encodeURIComponent(requestId)}/reports`, {
        'filter[category]': ENGAGEMENT,
        'fields[analyticsReports]': 'name,category',
        limit: 50,
      }),
    ),
  ).data;
  // Standard is smaller than Detailed and has every column used here.
  const named = (part: string) =>
    reports.find((r) => (str(r, 'name') ?? '').includes(`Discovery and Engagement ${part}`));
  const report =
    named('Standard') ??
    named('Detailed') ??
    reports.find((r) => (str(r, 'name') ?? '').includes('Discovery and Engagement'));
  if (!report) return [];
  const inst = parse(
    await http.get(
      q(`/v1/analyticsReports/${encodeURIComponent(report.id)}/instances`, {
        'filter[granularity]': 'DAILY',
        'fields[analyticsReportInstances]': 'granularity,processingDate',
        limit: 200,
      }),
    ),
  ).data;
  return inst
    .map((r) => ({ id: r.id, processingDate: str(r, 'processingDate') ?? '' }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.processingDate))
    .sort((a, b) => b.processingDate.localeCompare(a.processingDate));
}

/** Download URLs live 5 minutes, so callers fetch them right after this. */
export async function instanceSegments(
  http: AscHttp,
  instanceId: string,
): Promise<{ url: string; checksum: string | null }[]> {
  return parse(
    await http.get(
      q(`/v1/analyticsReportInstances/${encodeURIComponent(instanceId)}/segments`, {
        'fields[analyticsReportSegments]': 'checksum,sizeInBytes,url',
        limit: 200,
      }),
    ),
  ).data.flatMap((r) => {
    const url = str(r, 'url');
    return url?.startsWith('https://') ? [{ url, checksum: str(r, 'checksum') }] : [];
  });
}

/**
 * Fetch one pre-signed segment (no Authorization header: the URL carries its
 * own signature) and return the text. Gzip is detected by its magic bytes.
 */
export async function downloadSegment(
  url: string,
  checksum: string | null,
  doFetch: typeof fetch = fetch,
): Promise<string> {
  let res: Response;
  try {
    res = await doFetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
  } catch {
    throw appError('UNAVAILABLE', 'Could not download an App Store analytics report.', true);
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw appError(
      'UNAVAILABLE',
      'Apple couldn’t provide an analytics report. Try again later.',
      true,
    );
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.byteLength > MAX_SEGMENT_BYTES)
    throw appError('STORE_REJECTED', 'This analytics report is larger than Daybreak supports.');
  // Apple's checksum is an MD5 of the file it serves; skip the check if it's another kind.
  if (checksum && /^[0-9a-f]{32}$/i.test(checksum)) {
    const md5 = createHash('md5').update(bytes).digest('hex');
    if (md5.toLowerCase() !== checksum.toLowerCase())
      throw appError(
        'UNAVAILABLE',
        'An analytics report arrived damaged. It will be fetched again.',
        true,
      );
  }
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return (gz ? await unzip(bytes) : bytes).toString('utf8');
}

export interface FunnelRow {
  date: string;
  source: string;
  impressions: number;
  pageViews: number;
  gets: number;
}

/** One line of CSV or TSV, with quoted fields. */
function splitLine(line: string, sep: string): string[] {
  if (sep === '\t' || !line.includes('"')) return line.split(sep);
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/** Funnel counts for one day and one value of a report column. */
interface Sums {
  date: string;
  key: string;
  impressions: number;
  pageViews: number;
  gets: number;
}

/**
 * Sum the Discovery and Engagement rows per day and one column's value
 * (source type or territory). Columns are found by header name, and the
 * delimiter is read from the header line, so a reordered or comma-separated
 * file still parses.
 */
function summarizeBy(text: string, column: string, fallback: string, ascAppId?: string): Sums[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const header = lines[0];
  if (!header) return [];
  const sep = header.includes('\t') ? '\t' : ',';
  const cols = splitLine(header, sep).map((h) => h.trim().toLowerCase());
  const at = (name: string) => cols.indexOf(name);
  const [iDate, iEvent, iKey, iCounts] = ['date', 'event', column, 'counts'].map(at);
  const iPage = at('page type');
  const iEngage = at('engagement type');
  const iApp = at('app apple identifier');
  if ([iDate, iEvent, iKey, iCounts].some((i) => i === undefined || i < 0))
    throw appError(
      'STORE_REJECTED',
      'This analytics report has columns Daybreak doesn’t recognize.',
    );

  const sums = new Map<string, Sums>();
  for (const line of lines.slice(1)) {
    const f = splitLine(line, sep);
    const get = (i: number | undefined) => (i !== undefined && i >= 0 ? (f[i] ?? '').trim() : '');
    if (ascAppId && iApp >= 0 && get(iApp) && get(iApp) !== ascAppId) continue;
    const date = get(iDate).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const n = Number(get(iCounts));
    if (!Number.isFinite(n) || n <= 0) continue;
    const key = get(iKey) || fallback;
    const k = `${date}\u0000${key}`;
    const row = sums.get(k) ?? { date, key, impressions: 0, pageViews: 0, gets: 0 };
    const event = get(iEvent).toLowerCase();
    if (event === 'impression') row.impressions += n;
    else if (event === 'page view') {
      // The product page is the one a download decision happens on.
      if (iPage < 0 || get(iPage).toLowerCase() === 'product page') row.pageViews += n;
    } else if (get(iEngage).toLowerCase() === 'get') row.gets += n;
    sums.set(k, row);
  }
  return [...sums.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key),
  );
}

/** One funnel row per day and traffic source. */
export function summarizeEngagement(text: string, ascAppId?: string): FunnelRow[] {
  return summarizeBy(text, 'source type', 'Unavailable', ascAppId).map(({ key, ...r }) => ({
    ...r,
    source: key,
  }));
}

export interface TerritoryRow {
  date: string;
  /** Apple's Territory value, usually a two-letter code such as "DE". */
  territory: string;
  impressions: number;
  pageViews: number;
  gets: number;
}

/**
 * One funnel row per day and App Store territory. Older files without a
 * Territory column give nothing rather than failing the whole sync.
 */
export function summarizeTerritories(text: string, ascAppId?: string): TerritoryRow[] {
  const header = text.slice(0, text.search(/\r?\n/) >>> 0).toLowerCase();
  if (!header.includes('territory')) return [];
  return summarizeBy(text, 'territory', 'Unknown', ascAppId).map(({ key, ...r }) => ({
    ...r,
    territory: key,
  }));
}
