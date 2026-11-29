import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { appError } from '@daybreak/core';

/**
 * Read-only scan of an app's code for in-app purchase setup: StoreKit config
 * files and lines that mention purchases, plus product-id-looking strings.
 * Confined to the linked repo folder; symlinks are never followed.
 */
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'build',
  'dist',
  'out',
  'Pods',
  'DerivedData',
  '.dart_tool',
  '.gradle',
  '.idea',
  '.next',
  'vendor',
  '.build',
  'Carthage',
  'ios/Pods',
]);
const CODE_EXT = new Set([
  '.swift',
  '.m',
  '.dart',
  '.kt',
  '.java',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.json',
  '.plist',
  '.yaml',
  '.yml',
]);
const PURCHASE =
  /\b(StoreKit|SKProduct|Product\.products|Transaction\.|RevenueCat|Purchases\.|purchases_flutter|in_app_purchase|InAppPurchase|BillingClient|productId|product_id|productIdentifier|subscription|paywall|entitlement|offering)\b/i;
const PRODUCT_ID = /["'`]([A-Za-z][\w-]*(?:\.[\w-]+){2,})["'`]/g;
const MAX_FILES = 4000;
const MAX_FILE_BYTES = 300_000;
const MAX_OUTPUT = 30_000;

export interface PaywallScan {
  storekitFiles: { path: string; content: string }[];
  matches: { path: string; line: number; text: string }[];
  productIds: string[];
  filesScanned: number;
  truncated: boolean;
}

export async function scanPaywallCode(repoPath: string): Promise<PaywallScan> {
  const resolved = await realpath(repoPath).catch(() => null);
  if (!resolved) throw appError('NOT_FOUND', 'The linked code folder no longer exists.');
  const root: string = resolved;
  const out: PaywallScan = {
    storekitFiles: [],
    matches: [],
    productIds: [],
    filesScanned: 0,
    truncated: false,
  };
  const ids = new Set<string>();
  let budget = MAX_OUTPUT;

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 12 || out.filesScanned >= MAX_FILES) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.filesScanned >= MAX_FILES || budget <= 0) {
        out.truncated = true;
        return;
      }
      const full = join(dir, e.name);
      // Never leave the repo, never follow links.
      if (e.isSymbolicLink() || !full.startsWith(root + sep)) continue;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) await walk(full, depth + 1);
        continue;
      }
      const ext = extname(e.name).toLowerCase();
      const isStorekit = ext === '.storekit';
      if (!isStorekit && !CODE_EXT.has(ext)) continue;
      const st = await lstat(full).catch(() => null);
      if (!st?.isFile() || st.size > MAX_FILE_BYTES) continue;
      out.filesScanned++;
      const text = await readFile(full, 'utf8').catch(() => '');
      const rel = relative(root, full);
      if (isStorekit) {
        const content = text.slice(0, Math.min(12_000, budget));
        budget -= content.length;
        out.storekitFiles.push({ path: rel, content });
        for (const m of text.matchAll(/"productID"\s*:\s*"([^"]+)"/g)) if (m[1]) ids.add(m[1]);
        continue;
      }
      if (!PURCHASE.test(text)) continue;
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        if (budget <= 0 || !PURCHASE.test(line)) return;
        const t = line.trim().slice(0, 240);
        budget -= t.length + rel.length;
        out.matches.push({ path: rel, line: i + 1, text: t });
      });
      for (const m of text.matchAll(PRODUCT_ID)) {
        const id = m[1];
        // Product ids look like reverse-DNS; skip obvious non-ids.
        if (id && !/\.(swift|dart|png|json|js|ts|com\/)$/.test(id) && !id.includes('/'))
          ids.add(id);
      }
    }
  }

  await walk(root, 0);
  out.productIds = [...ids].slice(0, 100);
  return out;
}
