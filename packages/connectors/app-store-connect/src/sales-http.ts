import { appError } from '@daybreak/core';
import { SalesReportRequestSchema, type SalesReportRequest } from './sales';

const MAX_BYTES = 8 * 1024 * 1024;

/** Binary reports use a separate reader so JSON API error bodies never become report data. */
export function makeSalesReportReader(token: () => Promise<string>, doFetch: typeof fetch) {
  return async (input: SalesReportRequest): Promise<Uint8Array | null> => {
    const request = SalesReportRequestSchema.parse(input);
    const params = new URLSearchParams({
      'filter[vendorNumber]': request.vendorNumber,
      'filter[frequency]': request.frequency,
      'filter[reportDate]': request.reportDate,
      'filter[reportType]': 'SALES',
      'filter[reportSubType]': 'SUMMARY',
      'filter[version]': '1_0',
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      const auth = await token();
      let response: Response;
      try {
        response = await doFetch(
          `https://api.appstoreconnect.apple.com/v1/salesReports?${params}`,
          {
            headers: { Authorization: `Bearer ${auth}`, Accept: 'application/a-gzip' },
            signal: AbortSignal.timeout(15_000),
            redirect: 'error',
          },
        );
      } catch {
        throw appError(
          'UNAVAILABLE',
          'Could not download the Apple sales report. Try again.',
          true,
        );
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        const retryAfter = response.headers.get('retry-after');
        const seconds = retryAfter ? Number(retryAfter) : 0;
        const delay =
          Number.isFinite(seconds) && seconds > 0
            ? Math.min(seconds * 1000, 2000)
            : 250 * 2 ** attempt + Math.random() * 250;
        await response.body?.cancel();
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404) return null;
        if (response.status === 401)
          throw appError('AUTH_EXPIRED', 'Apple rejected this key. Reconnect App Store Connect.');
        if (response.status === 403)
          throw appError(
            'FORBIDDEN',
            'This Apple key cannot read sales reports. Check its Sales and Reports access and the vendor number.',
          );
        if (response.status === 429)
          throw appError(
            'RATE_LIMITED',
            'Apple is rate limiting sales reports. Try again shortly.',
            true,
          );
        throw appError(
          'UNAVAILABLE',
          'Apple could not provide this sales report. Check the vendor number and report period.',
          true,
        );
      }
      const reader = response.body?.getReader();
      if (!reader) throw appError('STORE_REJECTED', 'Apple returned an empty sales report.');
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BYTES) {
            await reader.cancel();
            throw appError('STORE_REJECTED', 'This sales report exceeds the supported size.');
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      return Buffer.concat(chunks);
    }
    throw appError('UNAVAILABLE', 'Apple could not provide this sales report.', true);
  };
}
