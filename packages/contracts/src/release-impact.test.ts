import { expect, it } from 'vitest';
import { contract } from './ipc';

it('validates release dates, app identity, stores and whole-week windows at the IPC boundary', () => {
  const input = { appId: '11111111-1111-4111-8111-111111111111', releasedOn: '2026-11-08' };
  const schema = contract['release.impact'].input;
  expect(schema.parse(input)).toEqual({ ...input, store: 'app_store', windowDays: 7, changes: [] });
  expect(schema.safeParse({ ...input, releasedOn: '2026-02-30' }).success).toBe(false);
  expect(schema.safeParse({ ...input, appId: 'unknown' }).success).toBe(false);
  expect(schema.safeParse({ ...input, windowDays: 8 }).success).toBe(false);
  expect(schema.safeParse({ ...input, changes: ['unknown'] }).success).toBe(false);
  expect(schema.safeParse({ ...input, store: 'unknown' }).success).toBe(false);
});
