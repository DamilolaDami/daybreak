import { expect, it } from 'vitest';
import { crashSignal, rankCrashes } from './crash-signals';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const old = NOW - 10 * 86_400_000;

it('flags a spike only with real volume over the 7-day median', () => {
  expect(crashSignal({ daily: [9, 9, 2, 3, 2, 4, 3, 2, 40], firstSeen: old }, NOW)).toEqual({
    events24h: 40,
    median7d: 3,
    signal: 'spike',
  });
  // Tripled, but too few events to alert on.
  expect(crashSignal({ daily: [1, 1, 1, 1, 1, 1, 1, 4], firstSeen: old }, NOW).signal).toBe(
    'steady',
  );
  // Busy but normal for this issue.
  expect(crashSignal({ daily: [50, 60, 55, 52, 58, 61, 57, 70], firstSeen: old }, NOW).signal).toBe(
    'steady',
  );
  expect(crashSignal({ daily: [], firstSeen: old }, NOW)).toEqual({
    events24h: 0,
    median7d: 0,
    signal: 'steady',
  });
});

it('calls an issue new for its first 24 hours and ranks spikes first', () => {
  expect(crashSignal({ daily: [0, 2], firstSeen: NOW - 3_600_000 }, NOW).signal).toBe('new');
  const ranked = rankCrashes([
    { id: 'a', signal: 'steady' as const, events24h: 99, lastSeen: 1 },
    { id: 'b', signal: 'new' as const, events24h: 1, lastSeen: 1 },
    { id: 'c', signal: 'spike' as const, events24h: 12, lastSeen: 1 },
  ]);
  expect(ranked.map((x) => x.id)).toEqual(['c', 'b', 'a']);
});
