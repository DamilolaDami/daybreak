/** Window chrome facts from the preload, read once before first paint. */
export const chrome = window.daybreak.chrome;

/**
 * Room for the macOS traffic lights (positioned at 18,18 in create-window.ts).
 * `left` clears the three buttons so controls can sit beside them.
 */
export const TRAFFIC_LIGHT_INSET = { top: 52, left: 84 } as const;
