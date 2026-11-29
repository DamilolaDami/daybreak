import { describe, expect, it } from 'vitest';
import { readExperiments } from './experiments';
import type { AscHttp } from './subscriptions';

describe('product page tests', () => {
  it('reads tests with their variants, newest first', async () => {
    let path = '';
    const http = {
      get: async (u: string) => {
        path = new URL(u).pathname;
        return {
          data: [
            {
              type: 'appStoreVersionExperiments',
              id: 'old',
              attributes: {
                name: 'Icon',
                state: 'COMPLETED',
                trafficProportion: 30,
                startDate: '2026-09-01T00:00:00Z',
                endDate: '2026-09-30T00:00:00Z',
              },
            },
            {
              type: 'appStoreVersionExperiments',
              id: 'new',
              attributes: {
                name: 'Bold screenshots',
                state: 'APPROVED',
                trafficProportion: 50,
                startDate: '2026-11-20T00:00:00Z',
              },
              relationships: {
                appStoreVersionExperimentTreatments: {
                  data: [{ type: 'appStoreVersionExperimentTreatments', id: 't1' }],
                },
              },
            },
          ],
          included: [
            { type: 'appStoreVersionExperimentTreatments', id: 't1', attributes: { name: 'Bold' } },
          ],
        };
      },
    } as unknown as AscHttp;
    const list = await readExperiments(http, '123');
    expect(path).toBe('/v1/apps/123/appStoreVersionExperimentsV2');
    expect(list.map((e) => [e.id, e.state, e.treatments])).toEqual([
      ['new', 'APPROVED', ['Bold']],
      ['old', 'COMPLETED', []],
    ]);
    expect(list[0]).toMatchObject({ trafficProportion: 50, endDate: null });
  });
});
