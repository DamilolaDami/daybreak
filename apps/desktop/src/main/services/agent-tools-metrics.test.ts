import { describe, expect, it, vi } from 'vitest';
import { AppSchema } from '@daybreak/contracts';
import { buildMetricsTools } from './agent-tools-metrics';

const app = AppSchema.parse({
  id: '69a6de7f-1234-47e3-a053-5b8c7c11a4d1',
  name: 'Example',
  ascAppId: '123',
  ascCredentialId: 'key',
  bundleId: 'com.example.app',
  packageName: null,
  playCredentialId: null,
  repoPath: null,
  createdAt: 1,
});
const input = { appId: app.id, vendorNumber: '12345', reportDate: '2026-11-27' };

describe('agent sales metrics tool', () => {
  function setup(available = false, saved: string | null = null) {
    const salesReport = vi.fn(async () => (available ? Buffer.from('bad report') : null));
    const salesClientFor = vi.fn(async () => ({
      listApps: async () => [
        { id: '123', name: 'Example', bundleId: 'com.example.app', sku: 'APP' },
      ],
      salesReport,
    }));
    const tool = buildMetricsTools({
      listApps: async () => [app],
      salesClientFor,
      savedVendorNumber: async () => saved,
      salesSummary: vi.fn(),
      subscriptionMetrics: vi.fn(),
    })[0];
    if (!tool) throw new Error('Expected metrics tool');
    return { tool, salesReport, salesClientFor };
  }
  it('exposes only a read-only tool and reports missing data as unavailable', async () => {
    const { tool, salesReport, salesClientFor } = setup();
    expect(tool.readOnly).toBe(true);
    expect(tool.name).toBe('get_sales_metrics');
    const result = await tool.run(tool.input.parse(input));
    expect(salesClientFor).toHaveBeenCalledWith('key');
    expect(salesReport).toHaveBeenCalledWith({
      vendorNumber: '12345',
      reportDate: '2026-11-27',
      frequency: 'DAILY',
    });
    expect(result).toMatchObject({ appId: app.id, status: 'unavailable', metrics: null });
    expect(JSON.stringify(result)).not.toContain('vendorNumber');
  });
  it('rejects unknown apps and invalid periods without accessing credentials', async () => {
    const { tool, salesClientFor } = setup();
    await expect(tool.run(tool.input.parse({ ...input, appId: 'absent' }))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(tool.input.safeParse({ ...input, frequency: 'MONTHLY' }).success).toBe(false);
    expect(salesClientFor).not.toHaveBeenCalled();
  });
  it('does not expose malformed report data as a successful summary', async () => {
    const { tool } = setup(true);
    await expect(tool.run(tool.input.parse(input))).rejects.toMatchObject({
      code: 'STORE_REJECTED',
    });
  });
  it('returns validated metrics for an available report and rejects Play-only apps', async () => {
    const { tool, salesReport } = setup();
    salesReport.mockResolvedValueOnce(
      Buffer.from(
        'Apple Identifier\tParent Identifier\tProduct Type Identifier\tUnits\tDeveloper Proceeds\tCustomer Price\tCurrency of Proceeds\tCustomer Currency\n' +
          '123\t\t1F\t2\t0\t0\tUSD\tUSD\n',
      ),
    );
    expect(await tool.run(tool.input.parse(input))).toMatchObject({
      status: 'available',
      metrics: { firstTimeDownloads: 2, moneyTotalsComplete: true },
    });
    const client = vi.fn(async () => {
      throw new Error('Must not access a credential');
    });
    const playTool = buildMetricsTools({
      listApps: async () => [
        { ...app, ascAppId: null, ascCredentialId: null, packageName: 'com.example.app' },
      ],
      salesClientFor: client,
      savedVendorNumber: async () => null,
      salesSummary: vi.fn(),
      subscriptionMetrics: vi.fn(),
    })[0];
    if (!playTool) throw new Error('Expected metrics tool');
    await expect(playTool.run(playTool.input.parse(input))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(client).not.toHaveBeenCalled();
  });
  it('uses the saved vendor number, and asks for one when none is saved', async () => {
    const { tool, salesReport } = setup(false, '999');
    const noVendor = { appId: input.appId, reportDate: input.reportDate };
    await tool.run(tool.input.parse(noVendor));
    expect(salesReport).toHaveBeenCalledWith(expect.objectContaining({ vendorNumber: '999' }));

    const bare = setup(false, null);
    await expect(bare.tool.run(bare.tool.input.parse(noVendor))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(bare.salesReport).not.toHaveBeenCalled();
  });
});
