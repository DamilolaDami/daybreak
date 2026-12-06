import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PAGE, readReleases, renderReleasesPage } from '../../../scripts/site-releases.mjs';

it('keeps the website’s /releases page in step with the app’s release notes', () => {
  // Fails after editing notes.json: run `node scripts/site-releases.mjs` and commit the page.
  expect(readFileSync(PAGE, 'utf8')).toBe(renderReleasesPage(readReleases()));
});

it('lists every version newest first, escaping note text', () => {
  const html = renderReleasesPage([
    {
      version: '9.0.0',
      publishedAt: Date.UTC(2027, 0, 2),
      title: 'A <b>',
      summary: 'S',
      highlights: [],
      fixes: [],
    },
    {
      version: '8.0.0',
      publishedAt: Date.UTC(2027, 0, 1),
      title: 'B',
      summary: 'S',
      highlights: [],
      fixes: ['x & y'],
    },
  ]);
  expect(html.indexOf('id="v9.0.0"')).toBeLessThan(html.indexOf('id="v8.0.0"'));
  expect(html).toContain('A &lt;b&gt;');
  expect(html).toContain('x &amp; y');
  expect(html).toContain('Download 9.0.0 for Mac');
});
