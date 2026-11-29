import type { DailyBrief } from '@daybreak/contracts';

type Rect = { x: number; y: number; width: number; height: number };

/** How many things in the brief wait on the user (setup hints don't count). */
export const needsOf = (b: DailyBrief) => b.top.filter((t) => t.kind !== 'setup').length + b.more;

/**
 * Where the popover goes: centred under the menu bar icon, kept inside the
 * screen's work area (an icon near the right edge pushes it left).
 */
export function popoverPosition(
  icon: Rect,
  area: Rect,
  size: { width: number; height: number },
  gap = 6,
): [number, number] {
  const centred = Math.round(icon.x + icon.width / 2 - size.width / 2);
  const x = Math.min(Math.max(centred, area.x + 8), area.x + area.width - size.width - 8);
  // macOS: the bar is at the top. A taskbar at the bottom (Windows) opens upward.
  const below = icon.y + icon.height + gap;
  const y =
    below + size.height <= area.y + area.height
      ? below
      : Math.max(area.y, icon.y - size.height - gap);
  return [x, Math.max(y, area.y)];
}

/**
 * A sun on the horizon, drawn as a 36×36 template bitmap (18pt @2x) so macOS
 * tints it for light and dark menu bars. Drawn in code: no asset to bundle.
 */
export function trayGlyph(size = 36): Buffer {
  const px = Buffer.alloc(size * size * 4);
  const s = size / 36;
  const cx = 18 * s;
  const cy = 23 * s;
  const r = 8.5 * s;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      // Soft edges: coverage from the distance to each shape's border.
      const sun = dy < 0 ? Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5)) : 0;
      const line = y >= 25 * s && y < 28 * s && x >= 3 * s && x < 33 * s ? 1 : 0;
      const a = Math.round(255 * Math.max(sun, line));
      const i = (y * size + x) * 4;
      px[i + 3] = a; // BGRA: black with alpha
    }
  }
  return px;
}
