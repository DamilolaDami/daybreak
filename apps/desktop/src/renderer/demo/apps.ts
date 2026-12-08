import type { Output } from '@daybreak/contracts';
import { DAY, ago, uid } from './time';

type App = Output<'apps.list'>[number];

export const TIDEPOOL = uid(1, 1);
export const FERNLY = uid(1, 2);
export const PACE = uid(1, 3);
export const KILN = uid(1, 4);

const ASC_KEY = 'demo-asc-key';
const PLAY_KEY = 'demo-play-key';

export const apps: App[] = [
  {
    id: TIDEPOOL,
    name: 'Tidepool',
    bundleId: 'studio.northlight.tidepool',
    packageName: 'studio.northlight.tidepool',
    ascAppId: '6471002201',
    ascCredentialId: ASC_KEY,
    playCredentialId: PLAY_KEY,
    repoPath: '~/code/tidepool',
    createdAt: ago(210 * DAY),
  },
  {
    id: FERNLY,
    name: 'Fernly',
    bundleId: 'studio.northlight.fernly',
    packageName: null,
    ascAppId: '6471002202',
    ascCredentialId: ASC_KEY,
    playCredentialId: null,
    repoPath: '~/code/fernly',
    createdAt: ago(180 * DAY),
  },
  {
    id: PACE,
    name: 'Pace Notes',
    bundleId: 'studio.northlight.pacenotes',
    packageName: 'studio.northlight.pacenotes',
    ascAppId: '6471002203',
    ascCredentialId: ASC_KEY,
    playCredentialId: PLAY_KEY,
    repoPath: '~/code/pace-notes',
    createdAt: ago(120 * DAY),
  },
  {
    id: KILN,
    name: 'Kiln',
    bundleId: 'studio.northlight.kiln',
    packageName: null,
    ascAppId: '6471002204',
    ascCredentialId: ASC_KEY,
    playCredentialId: null,
    repoPath: null,
    createdAt: ago(60 * DAY),
  },
];

export const appName = (id: string) => apps.find((a) => a.id === id)?.name ?? 'App';

/** Made-up app icons, drawn inline so the demo needs no network. */
export const icon = (from: string, to: string, glyph: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/>${glyph}</svg>`,
  )}`;

export const icons: Record<string, string> = {
  [TIDEPOOL]: icon(
    '#5ec8e5',
    '#2a5fc4',
    '<path d="M18 74c12-10 22-10 34 0s22 10 34 0 14-8 16-8v36H18z" fill="#fff" opacity=".9"/><path d="M18 58c12-10 22-10 34 0s22 10 34 0 14-8 16-8" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".55"/><circle cx="82" cy="34" r="11" fill="#ffe7a3"/>',
  ),
  [FERNLY]: icon(
    '#b6e39a',
    '#2f8a5b',
    '<path d="M60 98V40" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M60 46c-14-14-28-12-34-6 8 10 22 14 34 6zM60 62c14-14 28-12 34-6-8 10-22 14-34 6zM60 78c-14-12-26-10-32-4 8 9 20 12 32 4z" fill="#fff"/>',
  ),
  [PACE]: icon(
    '#ffb36b',
    '#e0473d',
    '<path d="M30 84l20-34 16 20 12-16 14 30" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="36" r="8" fill="#fff"/>',
  ),
  [KILN]: icon(
    '#c9a7f2',
    '#5a3fb0',
    '<path d="M40 92h40l6-30c2-12-8-22-26-22S32 50 34 62z" fill="#fff"/><path d="M60 22c6 6 6 12 0 16-6-4-6-10 0-16z" fill="#ffd27a"/>',
  ),
};
