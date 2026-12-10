import { z } from 'zod';
import { GrantedFolderSchema, GrantedFoldersSchema, type GrantedFolder } from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { SettingsRepo } from '@daybreak/db';

/**
 * The folders the user let the agent read (ADR 0028). Main checks a folder
 * before `add`; the worker only stores the list.
 */
const KEY = 'grantedFolders';
const MAX = 50;

type Repo = Pick<SettingsRepo, 'get' | 'set'>;

export const grantedFolders = (s: Repo): GrantedFolder[] => s.get(KEY, GrantedFoldersSchema) ?? [];

export function addGrantedFolder(s: Repo, raw: unknown, now = Date.now()) {
  const { path, name } = GrantedFolderSchema.pick({ path: true, name: true }).parse(raw);
  const current = grantedFolders(s);
  if (current.some((f) => f.path === path)) return { folders: current };
  if (current.length >= MAX)
    throw appError('INVALID_INPUT', `You can grant up to ${MAX} folders. Remove one first.`);
  const folders = [...current, { path, name, addedAt: now }];
  s.set(KEY, folders);
  return { folders };
}

export function revokeGrantedFolder(s: Repo, raw: unknown) {
  const { path } = z.object({ path: z.string() }).parse(raw);
  const folders = grantedFolders(s).filter((f) => f.path !== path);
  s.set(KEY, folders);
  return { folders };
}
