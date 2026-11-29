import { expect, it } from 'vitest';
import { ReadReleasesSchema, ReleaseNotesSchema } from './releases';
it('validates bundled release notes and rejects duplicate versions and unknown action destinations', () => {
  const note = {
    version: '0.2.0',
    publishedAt: 1,
    title: 'New release',
    summary: 'Improvements',
    highlights: [{ title: 'Search', description: 'Find your app', icon: 'search' }],
    fixes: [],
  };
  expect(ReleaseNotesSchema.parse([note])).toEqual([note]);
  expect(ReleaseNotesSchema.safeParse([note, note]).success).toBe(false);
  expect(
    ReleaseNotesSchema.safeParse([
      {
        ...note,
        highlights: [
          { ...note.highlights[0], action: { label: 'Apply', destination: 'approve_plan' } },
        ],
      },
    ]).success,
  ).toBe(false);
  expect(ReadReleasesSchema.safeParse(['invalid']).success).toBe(false);
});
