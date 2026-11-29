import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanPaywallCode } from './paywall-scan';

describe('scanPaywallCode', () => {
  it('finds StoreKit configs, purchase code and product ids, and stays inside the repo', async () => {
    const root = await mkdtemp(join(tmpdir(), 'repo-'));
    const outside = await mkdtemp(join(tmpdir(), 'outside-'));
    await writeFile(join(outside, 'Secret.swift'), 'let productId = "com.evil.leak.id"');
    await mkdir(join(root, 'App'));
    await mkdir(join(root, 'node_modules', 'x'), { recursive: true });
    await writeFile(
      join(root, 'App', 'Paywall.swift'),
      'import StoreKit\nlet ids = ["com.x.pro.monthly", "com.x.pro.yearly"]\nlet products = try await Product.products(for: ids)\n',
    );
    await writeFile(
      join(root, 'App', 'Config.storekit'),
      '{ "subscriptionGroups": [{ "subscriptions": [{ "productID": "com.x.pro.weekly", "displayPrice": "1.99" }] }] }',
    );
    await writeFile(
      join(root, 'node_modules', 'x', 'index.js'),
      'const productId = "com.lib.ignored.id"',
    );
    await symlink(outside, join(root, 'linked'));

    const scan = await scanPaywallCode(root);
    expect(scan.productIds.sort()).toEqual([
      'com.x.pro.monthly',
      'com.x.pro.weekly',
      'com.x.pro.yearly',
    ]);
    expect(scan.storekitFiles.map((f) => f.path)).toEqual(['App/Config.storekit']);
    expect(scan.matches.map((m) => m.line)).toEqual([1, 3]);
    expect(JSON.stringify(scan)).not.toContain('evil');
    expect(JSON.stringify(scan)).not.toContain('ignored');
  });
});
