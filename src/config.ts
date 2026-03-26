import { z } from 'zod'
import { readJson } from './storage/json-store.ts'

const envSchema = z.object({
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN is required'),
  GUILD_ID: z.string().min(1, 'GUILD_ID is required'),
  CLIENT_ID: z.string().min(1, 'CLIENT_ID is required'),
})

const configFileSchema = z.object({
  WELCOME_CHANNEL_ID: z.string().min(1),
  VERIFIED_ROLE_ID: z.string().min(1),
  MOD_LOG_CHANNEL_ID: z.string().min(1),
  LEVEL_UP_CHANNEL_ID: z.string().min(1),
})

export type BotConfig = z.infer<typeof configFileSchema>
export type BotEnv = z.infer<typeof envSchema>

export function loadEnv(): BotEnv {
  const result = envSchema.safeParse(process.env)
  if (!result.success) {
    console.error('Missing required env vars:', result.error.flatten().fieldErrors)
    process.exit(1)
  }
  return result.data
}

export function loadConfig(): BotConfig {
  const raw = readJson<unknown>('config.json', {})
  const result = configFileSchema.safeParse(raw)
  if (!result.success) {
    throw new Error(`Invalid config.json: ${JSON.stringify(result.error.flatten().fieldErrors)}`)
  }
  return result.data
}
