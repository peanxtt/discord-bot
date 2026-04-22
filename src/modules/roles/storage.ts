import { getDb } from '../../storage/db.ts'

export async function readAssignableRoles(guildId: string): Promise<string[]> {
  const db = getDb()
  const result = await db.execute({
    sql: 'SELECT assignable FROM guild_roles WHERE guild_id = ?',
    args: [guildId],
  })
  if (result.rows.length === 0) return []
  return JSON.parse((result.rows[0]?.['assignable'] ?? '[]') as string) as string[]
}

export async function writeAssignableRoles(guildId: string, ids: string[]): Promise<void> {
  const db = getDb()
  await db.execute({
    sql: 'INSERT OR REPLACE INTO guild_roles (guild_id, assignable) VALUES (?, ?)',
    args: [guildId, JSON.stringify(ids)],
  })
}
