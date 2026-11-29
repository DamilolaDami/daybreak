import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apps/desktop/package.json', import.meta.url));
const { z } = require('zod');
const desktop = fileURLToPath(new URL('../apps/desktop/', import.meta.url));
const pkg = z
  .object({ version: z.string().regex(/^\d+\.\d+\.\d+$/) })
  .parse(JSON.parse(readFileSync(`${desktop}/package.json`, 'utf8')));
const artifact = `Daybreak-${pkg.version}-arm64.dmg`;
const bytes = readFileSync(`${desktop}/dist/${artifact}`);
const feed = {
  version: pkg.version,
  platform: 'darwin',
  arch: 'arm64',
  publishedAt: Date.now(),
  summary: 'Search & ASO, a tidier workspace, release notes and update checks.',
  downloadUrl: `https://github.com/DamilolaDami/daybreak-releases/releases/download/v${pkg.version}/${artifact}`,
  sha256: createHash('sha256').update(bytes).digest('hex'),
};
writeFileSync(`${desktop}/dist/latest.json`, `${JSON.stringify(feed, null, 2)}\n`);
console.log(`Update feed: ${desktop}/dist/latest.json`);
