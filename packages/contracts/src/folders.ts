import { z } from 'zod';

/** A folder the user let the agent read (ADR 0028). Added only from main's folder dialog. */
export const GrantedFolderSchema = z.object({
  /** Absolute, symlink-resolved path. */
  path: z.string().min(1).max(1024),
  /** The folder's own name, for display. */
  name: z.string().max(255),
  addedAt: z.number().int(),
});
export type GrantedFolder = z.infer<typeof GrantedFolderSchema>;

export const GrantedFoldersSchema = z.array(GrantedFolderSchema).max(50);

export const GrantedFoldersViewSchema = z.object({ folders: GrantedFoldersSchema });
