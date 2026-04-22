import { getDb } from '../../src/storage/db.ts'

/**
 * Reset to a clean DB state for each test.
 * Call with await in beforeEach — must run BEFORE vi.resetModules().
 *
 * Strategy: all tests share one in-memory SQLite connection via
 * file::memory:?cache=shared. Isolation comes from DROP + recreate
 * on each reset, not from creating a new connection.
 *
 * IMPORTANT: we do NOT close the connection here. The in-memory DB lives
 * only as long as at least one connection is open. Keeping this module's
 * connection alive lets fresh db.ts module instances (created after
 * vi.resetModules()) reconnect to the same database and see the tables.
 */
export async function resetDb(): Promise<void> {
  process.env['TURSO_URL'] = 'file::memory:?cache=shared'
  delete process.env['TURSO_AUTH_TOKEN']
  const db = getDb()
  await db.batch(
    [
      'DROP TABLE IF EXISTS guild_rules',
      'DROP TABLE IF EXISTS guild_roles',
      `CREATE TABLE guild_rules (
         guild_id TEXT NOT NULL PRIMARY KEY,
         rules    TEXT NOT NULL DEFAULT '[]'
       )`,
      `CREATE TABLE guild_roles (
         guild_id   TEXT NOT NULL PRIMARY KEY,
         assignable TEXT NOT NULL DEFAULT '[]'
       )`,
    ],
    'write',
  )
}
