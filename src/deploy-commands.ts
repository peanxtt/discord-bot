import 'dotenv/config'
import { REST, Routes } from 'discord.js'
import { loadEnv } from './config.ts'
import { rulesCommand } from './modules/rules/index.ts'
import { musicCommands } from './modules/music/index.ts'
import { rolesCommand, rolesConfigCommand } from './modules/roles/index.ts'

const env = loadEnv()
const rest = new REST().setToken(env.BOT_TOKEN)

const commands = [
  rulesCommand.toJSON(),
  ...musicCommands.map(c => c.toJSON()),
  rolesCommand.toJSON(),
  rolesConfigCommand.toJSON(),
]

console.log(`[deploy] Registering ${commands.length} commands to guild ${env.GUILD_ID}...`)

await rest.put(
  Routes.applicationGuildCommands(env.CLIENT_ID, env.GUILD_ID),
  { body: commands }
)

console.log('[deploy] Commands registered successfully.')
