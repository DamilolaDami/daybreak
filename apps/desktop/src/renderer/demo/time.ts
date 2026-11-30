// Demo data is anchored to the moment the page loads, so it always reads as "this morning".
export const NOW = Date.now();
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const ago = (ms: number) => NOW - ms;

/** UTC calendar day `n` days before today, as YYYY-MM-DD. */
export const isoDay = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);

/** Valid v4-shaped ids that stay stable between reloads. */
export const uid = (group: number, n: number) =>
  `00000000-0000-4000-8${String(group).padStart(3, '0')}-${String(n).padStart(12, '0')}`;

/** A smooth, repeatable wobble in [-1, 1] for made-up series. */
export const wobble = (seed: number, i: number) =>
  Math.sin(i * 0.9 + seed) * 0.6 + Math.sin(i * 2.3 + seed * 1.7) * 0.4;
