import { expect, it } from 'vitest';
import { releasesFromReports } from './release-candidates';

it('dates each version by its first reported day and drops versions older than the history', () => {
  const days = [
    { date: '2026-11-03', versions: [{ version: '2.0', units: 4 }] },
    { date: '2026-11-01', versions: [{ version: '1.9', units: 9 }] },
    {
      date: '2026-11-02',
      versions: [
        { version: '1.9', units: 3 },
        { version: '2.0', units: 0 },
      ],
    },
    {
      date: '2026-11-04',
      versions: [
        { version: '2.0', units: 2 },
        { version: '2.1', units: 1 },
      ],
    },
  ];
  expect(releasesFromReports(days)).toEqual([
    { version: '2.1', firstSeen: '2026-11-04', source: 'reports', count: 1 },
    { version: '2.0', firstSeen: '2026-11-03', source: 'reports', count: 6 },
  ]);
  expect(releasesFromReports([])).toEqual([]);
});
