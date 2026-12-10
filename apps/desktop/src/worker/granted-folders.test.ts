import { expect, it } from 'vitest';
import { addGrantedFolder, grantedFolders, revokeGrantedFolder } from './granted-folders';

function fakeSettings() {
  const store = new Map<string, unknown>();
  return {
    get: <T>(key: string, schema: { safeParse(v: unknown): { success: boolean; data?: T } }) => {
      const r = schema.safeParse(store.get(key));
      return r.success ? (r.data ?? null) : null;
    },
    set: (key: string, value: unknown) => void store.set(key, value),
  };
}

it('adds a folder once, keeps order, and removes it', () => {
  const s = fakeSettings();
  expect(grantedFolders(s)).toEqual([]);
  addGrantedFolder(s, { path: '/Users/me/notes', name: 'notes' }, 1);
  addGrantedFolder(s, { path: '/Users/me/art', name: 'art' }, 2);
  expect(addGrantedFolder(s, { path: '/Users/me/notes', name: 'notes' }, 3).folders).toEqual([
    { path: '/Users/me/notes', name: 'notes', addedAt: 1 },
    { path: '/Users/me/art', name: 'art', addedAt: 2 },
  ]);
  expect(revokeGrantedFolder(s, { path: '/Users/me/notes' }).folders.map((f) => f.name)).toEqual([
    'art',
  ]);
});

it('caps the list', () => {
  const s = fakeSettings();
  for (let i = 0; i < 50; i++) addGrantedFolder(s, { path: `/f/${i}`, name: `${i}` });
  expect(() => addGrantedFolder(s, { path: '/f/x', name: 'x' })).toThrow(/up to 50/);
});
