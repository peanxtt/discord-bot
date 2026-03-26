import { SlashCommandBuilder, type Client, Events } from 'discord.js'
import { handlePlay, handleSkip, handleStop, handleQueue, handleNowPlaying } from './commands.ts'

export const musicCommands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play a song from YouTube')
    .addStringOption(opt => opt.setName('query').setDescription('Song name or URL').setRequired(true)),
  new SlashCommandBuilder().setName('skip').setDescription('Skip the current song'),
  new SlashCommandBuilder().setName('stop').setDescription('Stop playback and clear the queue'),
  new SlashCommandBuilder().setName('queue').setDescription('Show the current queue'),
  new SlashCommandBuilder().setName('nowplaying').setDescription('Show the current song'),
]

const commandMap: Record<string, (i: Parameters<typeof handlePlay>[0]) => Promise<void>> = {
  play: handlePlay,
  skip: handleSkip,
  stop: handleStop,
  queue: handleQueue,
  nowplaying: handleNowPlaying,
}

export function registerMusicModule(client: Client): void {
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return
    const handler = commandMap[interaction.commandName]
    if (!handler) return

    try {
      await handler(interaction)
    } catch (err) {
      console.error(`[music/${interaction.commandName}]`, err)
      const msg = 'Something went wrong with the music player.'
      if (interaction.deferred) await interaction.editReply(msg)
      else if (!interaction.replied) await interaction.reply({ content: msg, ephemeral: true })
    }
  })
}
