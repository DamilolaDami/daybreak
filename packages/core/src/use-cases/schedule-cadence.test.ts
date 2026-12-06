import { describe, expect, it } from 'vitest';
import { nextRunAfter } from './schedule-cadence';

// Local time on purpose: schedules follow the clock on the user's Mac.
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m, d, h, min).getTime();

describe('nextRunAfter', () => {
  it('runs later today when the hour hasn’t passed, else tomorrow', () => {
    const c = { every: 'day' as const, weekday: 1, hour: 9 };
    expect(nextRunAfter(c, at(2026, 11, 7, 8))).toBe(at(2026, 11, 7, 9));
    expect(nextRunAfter(c, at(2026, 11, 7, 9))).toBe(at(2026, 11, 8, 9));
  });

  it('skips the weekend for weekdays', () => {
    // Friday 5 December 2026, after 9 AM → Monday 7 December.
    expect(nextRunAfter({ every: 'weekday', weekday: 1, hour: 9 }, at(2026, 11, 4, 10))).toBe(
      at(2026, 11, 7, 9),
    );
  });

  it('finds the chosen day of the week', () => {
    // Sunday 6 December 2026 → Monday 7 December; then the Monday after.
    const c = { every: 'week' as const, weekday: 1, hour: 9 };
    expect(nextRunAfter(c, at(2026, 11, 6, 12))).toBe(at(2026, 11, 7, 9));
    expect(nextRunAfter(c, at(2026, 11, 7, 9, 1))).toBe(at(2026, 11, 14, 9));
  });
});
