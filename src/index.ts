import 'dotenv/config'
import { Events } from 'discord.js'
import { client } from './client.ts'
import { loadEnv } from './config.ts'
import { initDb } from './storage/db.ts'
import { registerRulesModule } from './modules/rules/index.ts'
import { registerOnboardingModule } from './modules/onboarding/index.ts'
import { registerMusicModule } from './modules/music/index.ts'
import { registerRolesModule } from './modules/roles/index.ts'

// Validate env on startup — exits with clear message if missing
const env = loadEnv()

// Register all modules
registerOnboardingModule(client)
registerRulesModule(client)
registerMusicModule(client)
registerRolesModule(client)

// Log when bot is ready
client.once(Events.ClientReady, (c) => {
  console.log(`[bot] Ready — logged in as ${c.user.tag}`)
})

// Global error handlers
process.on('unhandledRejection', (err) => {
  console.error('[process] Unhandled rejection:', err)
})
process.on('uncaughtException', (err) => {
  console.error('[process] Uncaught exception:', err)
  process.exit(1)
})
process.on('SIGTERM', () => {
  console.log('[process] SIGTERM received — shutting down')
  client.destroy()
  process.exit(0)
})

// Initialise DB schema then connect to Discord
await initDb()
await client.login(env.BOT_TOKEN)
