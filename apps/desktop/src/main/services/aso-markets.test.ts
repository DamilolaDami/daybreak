import { describe, expect, it, vi } from 'vitest';
import { AsoMarketsSchema, contract, type App } from '@daybreak/contracts';
import { asoMarkets } from './aso-markets';
import type { StoreSetupDeps } from './store-setup';

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'Fernly', ascAppId: null, ascCredentialId: null } as App;

describe('aso.markets', () => {
  it('asks the worker for 30 days of countries and returns a valid reply', async () => {
    const worker = vi.fn(async () => ({
      days: 30,
      territories: [{ territory: 'DE', impressions: 900, pageViews: 90, gets: 9 }],
    }));
    const deps = { listApps: async () => [app], worker } as unknown as StoreSetupDeps & {
      worker: typeof worker;
    };
    const out = await asoMarkets(deps, APP);
    expect(worker).toHaveBeenCalledWith('aso.territories', { appId: APP, days: 30 });
    expect(AsoMarketsSchema.parse(out)).toEqual(out);
    // Without App Store Connect the languages are unknown, so nothing is flagged.
    expect(out.locales).toBeNull();
    expect(out.gaps).toEqual([]);
    expect(out.markets[0]?.name).toBe('Germany');
  });

  it('is in the IPC contract with the markets schema', () => {
    expect(contract['aso.markets'].input.parse({ appId: APP })).toEqual({ appId: APP });
    expect(contract['aso.markets'].output).toBe(AsoMarketsSchema);
  });
});
