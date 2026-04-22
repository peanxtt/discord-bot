import { getDb } from '../../storage/db.ts'

export async function readRules(guildId: string): Promise<string[]> {
  const db = getDb()
  const result = await db.execute({
    sql: 'SELECT rules FROM guild_rules WHERE guild_id = ?',
    args: [guildId],
  })
  if (result.rows.length === 0) return []
  return JSON.parse((result.rows[0]?.['rules'] ?? '[]') as string) as string[]
}

export async function writeRules(guildId: string, rules: string[]): Promise<void> {
  const db = getDb()
  await db.execute({
    sql: 'INSERT OR REPLACE INTO guild_rules (guild_id, rules) VALUES (?, ?)',
    args: [guildId, JSON.stringify(rules)],
  })
}
