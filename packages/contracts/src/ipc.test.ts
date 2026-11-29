import { describe, expect, it } from 'vitest';
import { channels, contract } from './ipc';

describe('ipc contract', () => {
  it('lists every channel', () => {
    expect(channels).toEqual(Object.keys(contract));
  });

  it('rejects a non-uuid appId at the boundary', () => {
    const r = contract['reviews.list'].input.safeParse({ appId: 'nope' });
    expect(r.success).toBe(false);
  });

  it('fills defaults on apps.create', () => {
    const r = contract['apps.create'].input.parse({ name: '  Lunomeal ' });
    expect(r).toEqual({
      name: 'Lunomeal',
      bundleId: null,
      packageName: null,
      ascAppId: null,
      ascCredentialId: null,
      playCredentialId: null,
      repoPath: null,
    });
  });
});
