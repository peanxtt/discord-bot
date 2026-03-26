import { readJson, writeJson } from '../../storage/json-store.ts'

type RulesStore = Record<string, string[]>

export function readRules(guildId: string): string[] {
  const store = readJson<RulesStore>('rules.json', {})
  return store[guildId] ?? []
}

export function writeRules(guildId: string, rules: string[]): Promise<void> {
  const store = readJson<RulesStore>('rules.json', {})
  store[guildId] = rules
  return writeJson('rules.json', store)
}
