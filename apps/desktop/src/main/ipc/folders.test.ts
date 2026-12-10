import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { contract } from '@daybreak/contracts';
import { buildFolderHandlers } from './folders';

let home: string;
beforeAll(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'daybreak-ipc-folders-')));
  await mkdir(join(home, 'notes'));
});
afterAll(() => rm(home, { recursive: true, force: true }));

function setup(picked: string | null) {
  const call = vi.fn(async (channel: string, input: unknown) =>
    channel === 'folders.add'
      ? { folders: [{ ...(input as object), addedAt: 1 }] }
      : { folders: [] },
  );
  const handlers = buildFolderHandlers({
    worker: { call },
    places: { home, userData: join(home, 'Library', 'Daybreak') },
    pick: async () => ({ path: picked }),
  });
  return { handlers, call };
}

it('round-trips the folder schemas', () => {
  const view = { folders: [{ path: '/a', name: 'a', addedAt: 1 }] };
  expect(contract['folders.list'].output.parse(view)).toEqual(view);
  expect(contract['folders.grant'].output.parse({ ...view, added: '/a' })).toEqual({
    ...view,
    added: '/a',
  });
  expect(() => contract['folders.revoke'].input.parse({ path: '' })).toThrow();
});

it('grants only the folder main picked, after checking it', async () => {
  const { handlers, call } = setup(join(home, 'notes'));
  const r = await handlers['folders.grant']({});
  expect(call).toHaveBeenCalledWith('folders.add', { path: join(home, 'notes'), name: 'notes' });
  expect(r.added).toBe(join(home, 'notes'));
});

it('adds nothing when the dialog is cancelled or the folder is refused', async () => {
  const cancelled = setup(null);
  expect((await cancelled.handlers['folders.grant']({})).added).toBeNull();
  const broad = setup(home);
  await expect(broad.handlers['folders.grant']({})).rejects.toThrow(/too broad/);
  expect([...cancelled.call.mock.calls, ...broad.call.mock.calls].map((c) => c[0])).not.toContain(
    'folders.add',
  );
});
