import { z } from 'zod';
import { appError } from '@daybreak/core';
import { makeGoogleToken, type ServiceAccount } from './index';

/**
 * Google Play's statistics reports. Play doesn't serve these over its API:
 * it writes monthly CSVs to a private Cloud Storage bucket the developer
 * account owns (Play Console → Download reports → Copy Cloud Storage URI).
 */
const STORAGE_SCOPE = 'https://www.googleapis.com/auth/devstorage.read_only';
const STORAGE_BASE = 'https://storage.googleapis.com/storage/v1';
const MAX_BYTES = 4 * 1024 * 1024;

/** Accepts the URI Play Console copies (gs://pubsite_prod_…/stats/…) or a bare bucket name. */
export const ReportsBucketSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/^gs:\/\//, '').split('/')[0] ?? '')
  .pipe(
    z
      .string()
      .regex(
        /^pubsite_prod_(rev_)?[0-9a-z_]{6,60}$/,
        'Use the Cloud Storage URI from Play Console → Download reports (it starts with gs://pubsite_prod_)',
      ),
  );

export interface PlayInstallDay {
  date: string;
  /** New users installing for the first time on any of their devices. */
  userInstalls: number;
  userUninstalls: number;
  deviceInstalls: number;
  /** App updates installed. */
  updates: number;
  activeDevices: number | null;
}

/** Play's CSVs are UTF-16LE with a BOM (older ones UTF-8): decode either. */
export function decodeReport(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes.slice(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes.slice(2));
  return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
}

/** One CSV line with quoted fields ("" is an escaped quote). */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((f) => f.trim());
}

const count = z
  .string()
  .regex(/^-?\d+$/)
  .transform(Number)
  .pipe(z.number().int().safe());

/** Parse an installs "overview" report for one package. Rows for other packages are dropped. */
export function parseInstallsOverview(text: string, packageName: string): PlayInstallDay[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const header = splitCsv(lines.shift() ?? '');
  const col = (name: string) => header.indexOf(name);
  const need = [
    'Date',
    'Package Name',
    'Daily User Installs',
    'Daily User Uninstalls',
    'Daily Device Installs',
  ];
  if (need.some((n) => col(n) < 0))
    throw appError(
      'STORE_REJECTED',
      'Google Play returned an installs report in an unexpected format.',
    );
  const updatesCol =
    col('Update events') >= 0 ? col('Update events') : col('Daily Device Upgrades');
  const activeCol = col('Active Device Installs');
  const days: PlayInstallDay[] = [];
  for (const line of lines) {
    const f = splitCsv(line);
    if (f[col('Package Name')] !== packageName) continue;
    const date = f[col('Date')] ?? '';
    const parsed = z
      .object({
        date: z.iso.date(),
        userInstalls: count,
        userUninstalls: count,
        deviceInstalls: count,
        updates: count,
      })
      .safeParse({
        date,
        userInstalls: f[col('Daily User Installs')],
        userUninstalls: f[col('Daily User Uninstalls')],
        deviceInstalls: f[col('Daily Device Installs')],
        updates: updatesCol >= 0 ? f[updatesCol] : '0',
      });
    if (!parsed.success)
      throw appError(
        'STORE_REJECTED',
        'Google Play returned an installs report row that couldn’t be read. Report values were not included.',
      );
    const active = activeCol >= 0 ? count.safeParse(f[activeCol]) : null;
    days.push({ ...parsed.data, activeDevices: active?.success ? active.data : null });
  }
  return days;
}

/** Reads report files from the developer account's bucket with a read-only storage token. */
export function createPlayReportsReader(
  account: ServiceAccount,
  bucket: string,
  opts: { fetch?: typeof fetch; now?: () => number } = {},
) {
  const doFetch = opts.fetch ?? fetch;
  const token = makeGoogleToken(account, STORAGE_SCOPE, opts);
  const bucketName = ReportsBucketSchema.parse(bucket);

  async function object(name: string): Promise<Uint8Array | null> {
    let res: Response;
    try {
      res = await doFetch(
        `${STORAGE_BASE}/b/${encodeURIComponent(bucketName)}/o/${encodeURIComponent(name)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${await token()}` },
          signal: AbortSignal.timeout(15_000),
          redirect: 'error',
        },
      );
    } catch {
      throw appError('UNAVAILABLE', 'Could not reach Google Cloud Storage. Try again.', true);
    }
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    if (res.status === 401 || res.status === 403) {
      await res.body?.cancel();
      throw appError(
        'FORBIDDEN',
        'This service account can’t read your Play reports. In Play Console → Users and permissions, give it “View app information and download bulk reports”.',
      );
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw appError('UNAVAILABLE', 'Google Cloud Storage had a problem. Try again shortly.', true);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES)
      throw appError('STORE_REJECTED', 'This Play report is larger than expected.');
    return buf;
  }

  return {
    /** One month of daily installs for a package; null when Play hasn't written that file. */
    async installs(packageName: string, month: string): Promise<PlayInstallDay[] | null> {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
        throw appError('INVALID_INPUT', 'Use YYYY-MM for the report month.');
      const file = `stats/installs/installs_${packageName}_${month.replace('-', '')}_overview.csv`;
      const bytes = await object(file);
      return bytes ? parseInstallsOverview(decodeReport(bytes), packageName) : null;
    },
  };
}
