import { createClient, type Client } from '@libsql/client'

let _client: Client | null = null

export function getDb(): Client {
  if (!_client) {
    const url = process.env['TURSO_URL']
    if (!url) throw new Error('TURSO_URL env var is required')
    const authToken = process.env['TURSO_AUTH_TOKEN']
    _client = createClient(authToken ? { url, authToken } : { url })
  }
  return _client
}

/** Reset the singleton — used in tests between runs to get a clean in-memory DB. */
export function resetDbClient(): void {
  _client = null
}

/** Create tables if they don't exist. Call once on startup before client.login(). */
export async function initDb(): Promise<void> {
  const db = getDb()
  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS guild_rules (
         guild_id TEXT NOT NULL PRIMARY KEY,
         rules    TEXT NOT NULL DEFAULT '[]'
       )`,
      `CREATE TABLE IF NOT EXISTS guild_roles (
         guild_id   TEXT NOT NULL PRIMARY KEY,
         assignable TEXT NOT NULL DEFAULT '[]'
       )`,
    ],
    'write',
  )
}
