import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apps/desktop/package.json', import.meta.url));
const { z } = require('zod');
const updaterRequire = createRequire(require.resolve('electron-updater'));
const yaml = updaterRequire('js-yaml');
const desktop = fileURLToPath(new URL('../apps/desktop/', import.meta.url));
const pkg = z
  .object({ version: z.string().regex(/^\d+\.\d+\.\d+$/) })
  .parse(JSON.parse(readFileSync(`${desktop}/package.json`, 'utf8')));
// The one-line summary shown with the update, e.g. the release notes' summary.
const summary = z
  .string()
  .trim()
  .min(1, 'Usage: node scripts/create-update-feed.mjs "<summary>"')
  .max(500)
  .parse(process.argv[2] ?? '');
const artifact = `Daybreak-${pkg.version}-arm64.dmg`;
const bytes = readFileSync(`${desktop}/dist/${artifact}`);
const feed = {
  version: pkg.version,
  platform: 'darwin',
  arch: 'arm64',
  publishedAt: Date.now(),
  summary,
  downloadUrl: `https://github.com/DamilolaDami/daybreak-releases/releases/download/v${pkg.version}/${artifact}`,
  sha256: createHash('sha256').update(bytes).digest('hex'),
};
writeFileSync(`${desktop}/dist/latest.json`, `${JSON.stringify(feed, null, 2)}\n`);
// Stapling the outer DMG changes its checksum after electron-builder wrote
// the manifest. Refresh that entry without changing the ZIP/blockmap data.
const manifestPath = `${desktop}/dist/latest-mac.yml`;
const manifest = z
  .object({
    version: z.literal(pkg.version),
    files: z.array(
      z.object({ url: z.string(), sha512: z.string(), size: z.number() }).passthrough(),
    ),
  })
  .passthrough()
  .parse(yaml.load(readFileSync(manifestPath, 'utf8')));
const entry = manifest.files.find((file) => file.url === artifact);
if (entry) {
  entry.sha512 = createHash('sha512').update(bytes).digest('base64');
  entry.size = bytes.length;
}
writeFileSync(manifestPath, yaml.dump(manifest));
console.log(`Update feed: ${desktop}/dist/latest.json`);
