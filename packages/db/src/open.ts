import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { pendingMigrations, runMigrations } from './migrate';
import * as schema from './schema';

export type DB = BetterSQLite3Database<typeof schema>;

export interface OpenedDatabase {
  db: DB;
  sqlite: Database.Database;
  applied: string[];
  backupPath: string | null;
  close(): void;
}

/**
 * Open (or create) the profile database: WAL mode, foreign keys on, and any
 * pending migrations applied. An existing file is backed up before migrating.
 * Only the worker process calls this (AGENTS.md §3: sole DB writer).
 */
export async function openDatabase(path: string): Promise<OpenedDatabase> {
  const existed = path !== ':memory:' && existsSync(path);
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const pending = pendingMigrations(sqlite);
  let backupPath: string | null = null;
  if (existed && pending.length > 0) {
    backupPath = `${path}.bak-${Date.now()}`;
    await sqlite.backup(backupPath);
  }
  const applied = runMigrations(sqlite, pending);

  return {
    db: drizzle(sqlite, { schema }),
    sqlite,
    applied,
    backupPath,
    close: () => sqlite.close(),
  };
}
