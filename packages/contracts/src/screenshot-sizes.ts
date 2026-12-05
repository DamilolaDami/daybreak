/**
 * Pixel sizes App Store Connect accepts per screenshot slot (portrait; the
 * landscape size is the same pair swapped). Used to warn before a plan is
 * drafted, so a wrong export is caught here rather than as a failed upload.
 * Unknown slots aren't checked.
 */
const SIZES: Record<string, [number, number][]> = {
  APP_IPHONE_67: [
    [1290, 2796],
    [1320, 2868],
    [1260, 2736],
  ],
  APP_IPHONE_65: [
    [1242, 2688],
    [1284, 2778],
  ],
  APP_IPHONE_61: [
    [1179, 2556],
    [1170, 2532],
    [1206, 2622],
  ],
  APP_IPHONE_58: [
    [1125, 2436],
    [1080, 2340],
    [1170, 2532],
  ],
  APP_IPHONE_55: [[1242, 2208]],
  APP_IPAD_PRO_3GEN_129: [
    [2048, 2732],
    [2064, 2752],
  ],
  APP_IPAD_PRO_129: [[2048, 2732]],
  APP_IPAD_105: [[1668, 2224]],
};

/** A sentence saying why the size is wrong for this slot, or null if it fits (or isn't checked). */
export function screenshotSizeProblem(
  displayType: string,
  width: number,
  height: number,
): string | null {
  const ok = SIZES[displayType];
  if (!ok) return null;
  const fits = ok.some(([w, h]) => (w === width && h === height) || (w === height && h === width));
  if (fits) return null;
  const list = ok.map(([w, h]) => `${w}×${h}`).join(', ');
  return `${width}×${height} doesn’t fit this device size. Apple accepts ${list} (or landscape).`;
}

/** Every checked slot this exact size fits (portrait or landscape), so an agent needn't guess. */
export function screenshotSlotsFor(width: number, height: number): string[] {
  return Object.entries(SIZES)
    .filter(([, sizes]) =>
      sizes.some(([w, h]) => (w === width && h === height) || (w === height && h === width)),
    )
    .map(([slot]) => slot);
}
