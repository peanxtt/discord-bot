import { z } from 'zod'
import { readJson, writeJson } from '../../storage/json-store.ts'

const GuildRolesSchema = z.object({ assignable: z.array(z.string()) })
const RolesFileSchema = z.record(z.string(), GuildRolesSchema)

export function readAssignableRoles(guildId: string): string[] {
  const raw = readJson<unknown>('roles.json', {})
  const parsed = RolesFileSchema.safeParse(raw)
  const data = parsed.success ? parsed.data : {}
  return data[guildId]?.assignable ?? []
}

export function writeAssignableRoles(guildId: string, ids: string[]): Promise<void> {
  const raw = readJson<unknown>('roles.json', {})
  const parsed = RolesFileSchema.safeParse(raw)
  const data = parsed.success ? parsed.data : {}
  data[guildId] = { assignable: ids }
  return writeJson('roles.json', data)
}
