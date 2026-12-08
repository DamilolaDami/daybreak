import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { App } from '@daybreak/contracts';
import { setAppRepo } from './app-repo';

const APP = '00000000-0000-4000-8000-0000000000a1';

function fakeApps() {
  let app: App = {
    id: APP,
    name: 'Fernly',
    bundleId: null,
    packageName: null,
    ascAppId: null,
    ascCredentialId: null,
    playCredentialId: null,
    repoPath: null,
    createdAt: 1,
  };
  return {
    get: (id: string) => (id === APP ? app : null),
    setRepoPath: (id: string, repoPath: string | null) =>
      id === APP ? (app = { ...app, repoPath }) : null,
  };
}

const okGit = async () => '/x\n';
const noGit = async () => {
  throw new Error('fatal: not a git repository');
};

describe('setAppRepo', () => {
  it('links a folder inside a git repo, and unlinks with null', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'daybreak-repo-'));
    const apps = fakeApps();
    expect((await setAppRepo(apps, { appId: APP, repoPath: dir }, { git: okGit })).repoPath).toBe(
      dir,
    );
    expect((await setAppRepo(apps, { appId: APP, repoPath: null })).repoPath).toBeNull();
  });

  it('refuses folders that are missing, relative or not in git, and unknown apps', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'daybreak-repo-'));
    const apps = fakeApps();
    await expect(
      setAppRepo(apps, { appId: APP, repoPath: dir }, { git: noGit }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT', message: /git repository/ });
    await expect(
      setAppRepo(apps, { appId: APP, repoPath: join(dir, 'gone') }, { git: okGit }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      setAppRepo(apps, { appId: APP, repoPath: 'code/fernly' }, { git: okGit }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(setAppRepo(apps, { appId: 'other', repoPath: null })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(apps.get(APP)?.repoPath).toBeNull();
  });
});
