import { Client, GatewayIntentBits } from 'discord.js'

export const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,      // Required for guildMemberAdd (privileged)
    GatewayIntentBits.GuildVoiceStates,  // Required for voice channel tracking
    GatewayIntentBits.GuildMessages,     // Required for counting/leveling (Phase 2)
    GatewayIntentBits.MessageContent,    // Required for reading message content (privileged)
  ],
})
