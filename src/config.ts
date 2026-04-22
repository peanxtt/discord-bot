import { z } from 'zod'

const envSchema = z.object({
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN is required'),
  GUILD_ID: z.string().min(1, 'GUILD_ID is required'),
  CLIENT_ID: z.string().min(1, 'CLIENT_ID is required'),
  TURSO_URL: z.string().min(1, 'TURSO_URL is required'),
  TURSO_AUTH_TOKEN: z.string().optional(),
  // Guild config — promoted from data/config.json
  WELCOME_CHANNEL_ID: z.string().min(1, 'WELCOME_CHANNEL_ID is required'),
  VERIFIED_ROLE_ID: z.string().min(1, 'VERIFIED_ROLE_ID is required'),
  MOD_LOG_CHANNEL_ID: z.string().min(1, 'MOD_LOG_CHANNEL_ID is required'),
  LEVEL_UP_CHANNEL_ID: z.string().min(1, 'LEVEL_UP_CHANNEL_ID is required'),
})

export type BotEnv = z.infer<typeof envSchema>

export function loadEnv(): BotEnv {
  const result = envSchema.safeParse(process.env)
  if (!result.success) {
    console.error('Missing required env vars:', result.error.flatten().fieldErrors)
    process.exit(1)
  }
  return result.data
}
