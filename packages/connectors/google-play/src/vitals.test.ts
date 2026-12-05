import { exportPKCS8, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { createPlayVitalsReader } from './vitals';

async function account() {
  const { privateKey } = await generateKeyPair('RS256', { extractable: true });
  return {
    projectId: 'p',
    clientEmail: 'play@p.iam.gserviceaccount.com',
    privateKey: await exportPKCS8(privateKey),
    tokenUri: 'https://oauth2.googleapis.com/token',
  };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('Android vitals', () => {
  it('queries daily crash rate by version up to the freshest complete day', async () => {
    const bodies: unknown[] = [];
    const fetchFake = (async (url: string, init?: RequestInit) => {
      if (url.includes('oauth2')) return json(200, { access_token: 't', expires_in: 3600 });
      if (url.endsWith('/crashRateMetricSet'))
        return json(200, {
          freshnessInfo: {
            freshnesses: [
              {
                aggregationPeriod: 'DAILY',
                latestEndTime: {
                  year: 2026,
                  month: 12,
                  day: 3,
                  timeZone: { id: 'America/Los_Angeles' },
                },
              },
            ],
          },
        });
      if (url.endsWith(':query')) {
        bodies.push(JSON.parse(String(init?.body)));
        return json(200, {
          rows: [
            {
              startTime: { year: 2026, month: 12, day: 2 },
              dimensions: [{ dimension: 'versionCode', stringValue: '290' }],
              metrics: [
                { metric: 'crashRate', decimalValue: { value: '0.0123' } },
                { metric: 'distinctUsers', decimalValue: { value: '4100' } },
              ],
            },
          ],
        });
      }
      throw new Error(url);
    }) as typeof fetch;
    const reader = createPlayVitalsReader(await account(), { fetch: fetchFake });
    expect(await reader.crashRate('com.example.app', 7)).toEqual([
      { date: '2026-12-02', versionCode: '290', rate: 0.0123, distinctUsers: 4100 },
    ]);
    expect(bodies[0]).toMatchObject({
      timelineSpec: {
        aggregationPeriod: 'DAILY',
        startTime: { year: 2026, month: 11, day: 26 },
        endTime: { year: 2026, month: 12, day: 3 },
      },
      dimensions: ['versionCode'],
      metrics: ['crashRate', 'distinctUsers'],
    });
  });

  it('explains how to turn on the Reporting API', async () => {
    const fetchFake = (async (url: string) =>
      url.includes('oauth2')
        ? json(200, { access_token: 't', expires_in: 3600 })
        : json(403, {
            error: { message: 'API has not been used in project 1 before or it is disabled' },
          })) as typeof fetch;
    const reader = createPlayVitalsReader(await account(), { fetch: fetchFake });
    await expect(reader.anrRate('com.example.app', 7)).rejects.toThrow(
      /Developer Reporting API is off/,
    );
  });
});
