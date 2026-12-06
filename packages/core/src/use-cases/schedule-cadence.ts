import type { ScheduleCadence } from '@daybreak/contracts';

const DAY = 86_400_000;

/**
 * The first run time strictly after `after`, in the machine's local time.
 * "weekday" skips Saturday and Sunday. Walks day by day so daylight-saving
 * shifts land on the right local hour.
 */
export function nextRunAfter(cadence: ScheduleCadence, after: number): number {
  const d = new Date(after);
  d.setHours(cadence.hour, 0, 0, 0);
  for (let i = 0; i < 9; i++) {
    const day = d.getDay();
    const fits =
      cadence.every === 'day' ||
      (cadence.every === 'weekday' && day !== 0 && day !== 6) ||
      (cadence.every === 'week' && day === cadence.weekday);
    if (fits && d.getTime() > after) return d.getTime();
    d.setDate(d.getDate() + 1);
    d.setHours(cadence.hour, 0, 0, 0);
  }
  return after + 7 * DAY;
}
