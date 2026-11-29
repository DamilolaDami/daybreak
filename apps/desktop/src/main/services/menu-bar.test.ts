import { describe, expect, it } from 'vitest';
import { DailyBriefSchema } from '@daybreak/contracts';
import { needsOf, popoverPosition, trayGlyph } from './menu-bar';

const brief = DailyBriefSchema.parse({
  generatedAt: 1,
  since: 0,
  headline: 'Apple rejected EatWise 2.1',
  summary: [],
  top: [
    {
      id: 'rejected:v1',
      kind: 'rejection',
      title: 'Apple rejected EatWise 2.1',
      why: 'App Review sent notes.',
      action: 'See builds',
      appId: 'a1',
      target: { type: 'app', appId: 'a1', tab: 'builds' },
      score: 200,
    },
    {
      id: 'setup:all',
      kind: 'setup',
      title: 'Turn on sales',
      why: 'Add your vendor number.',
      action: 'Set up',
      appId: null,
      target: { type: 'settings', section: 'keys' },
      score: 5,
    },
  ],
  more: 2,
  apps: [],
  wins: [],
  muted: { apps: 0, shortReviews: 0 },
});

const area = { x: 0, y: 25, width: 1440, height: 875 };
const size = { width: 380, height: 560 };

describe('menu bar brief', () => {
  it('counts what waits on you, not setup hints', () => {
    expect(needsOf(brief)).toBe(3);
  });

  it('centres the popover under the icon', () => {
    expect(popoverPosition({ x: 700, y: 0, width: 40, height: 24 }, area, size)).toEqual([530, 30]);
  });

  it('keeps it on screen next to the right edge', () => {
    expect(popoverPosition({ x: 1400, y: 0, width: 30, height: 24 }, area, size)).toEqual([
      1052, 30,
    ]);
  });

  it('opens upward from a taskbar at the bottom', () => {
    const bottom = { x: 0, y: 0, width: 1440, height: 860 };
    expect(popoverPosition({ x: 700, y: 862, width: 24, height: 38 }, bottom, size)).toEqual([
      522, 296,
    ]);
  });

  it('draws a template glyph: transparent corners, solid horizon', () => {
    const px = trayGlyph(36);
    expect(px.length).toBe(36 * 36 * 4);
    expect(px[3]).toBe(0);
    expect(px[(26 * 36 + 18) * 4 + 3]).toBe(255);
  });
});
