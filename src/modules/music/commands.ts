import type { ChatInputCommandInteraction, GuildMember } from 'discord.js'
import { EmbedBuilder } from 'discord.js'
import {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  type VoiceConnection,
  type AudioPlayer,
  type DiscordGatewayAdapterCreator,
} from '@discordjs/voice'
import { createQueue, type SongQueue } from './queue.ts'
import { resolveSongInfo, resolveStreamUrl } from './player.ts'

// Per-guild state — module-level maps
const queues = new Map<string, SongQueue>()
const players = new Map<string, AudioPlayer>()
const connections = new Map<string, VoiceConnection>()
const currentSongs = new Map<string, string>() // guildId → current song title

function cleanup(guildId: string): void {
  connections.get(guildId)?.destroy()
  connections.delete(guildId)
  players.delete(guildId)
  queues.delete(guildId)
  currentSongs.delete(guildId)
}

async function playNext(guildId: string, player: AudioPlayer, queue: SongQueue): Promise<void> {
  const song = queue.dequeue()
  if (!song) {
    cleanup(guildId)
    return
  }
  currentSongs.set(guildId, song.title)
  try {
    const streamUrl = await resolveStreamUrl(song.url)
    const resource = createAudioResource(streamUrl)
    player.play(resource)
  } catch {
    // Skip broken stream, try next
    await playNext(guildId, player, queue)
  }
}

export async function handlePlay(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = interaction.member as GuildMember
  const voiceChannel = member.voice.channel

  if (!voiceChannel) {
    await interaction.reply({ content: 'Join a voice channel first.', ephemeral: true })
    return
  }

  await interaction.deferReply()

  const query = interaction.options.getString('query', true)
  const guildId = interaction.guildId!

  try {
    const [songInfo] = await Promise.all([resolveSongInfo(query)])
    const song = { title: songInfo.title, url: songInfo.url, requestedBy: interaction.user.id }

    let queue = queues.get(guildId)
    const isPlaying = players.has(guildId)

    if (!queue) {
      queue = createQueue()
      queues.set(guildId, queue)
    }

    const added = queue.enqueue(song)
    if (!added) {
      await interaction.editReply('Queue is full (max 20 songs). Use /skip or /stop first.')
      return
    }

    if (isPlaying) {
      await interaction.editReply(`Queued: **${song.title}** (position ${queue.size()})`)
      return
    }

    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId,
      adapterCreator: voiceChannel.guild.voiceAdapterCreator as unknown as DiscordGatewayAdapterCreator,
    })
    connections.set(guildId, connection)

    const player = createAudioPlayer()
    players.set(guildId, player)
    connection.subscribe(player)

    player.on(AudioPlayerStatus.Idle, () => {
      void playNext(guildId, player, queue!)
    })

    connection.on(VoiceConnectionStatus.Disconnected, () => {
      cleanup(guildId)
    })

    // Resolve the stream directly for the first song so errors propagate to the catch below
    const firstSong = queue.dequeue()!
    currentSongs.set(guildId, firstSong.title)
    const streamUrl = await resolveStreamUrl(firstSong.url)
    const resource = createAudioResource(streamUrl)
    player.play(resource)
    await interaction.editReply(`Now playing: **${firstSong.title}**`)
  } catch (err) {
    const msg = err instanceof Error && err.message === 'TIMEOUT'
      ? 'Search timed out. Try again.'
      : "Couldn't find that track. Try a different search."
    await interaction.editReply(msg)
  }
}

export async function handleSkip(interaction: ChatInputCommandInteraction): Promise<void> {
  const player = players.get(interaction.guildId!)
  if (!player) {
    await interaction.reply({ content: 'Nothing is playing.', ephemeral: true })
    return
  }
  player.stop()
  await interaction.reply('Skipped.')
}

export async function handleStop(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!
  if (!players.has(guildId)) {
    await interaction.reply({ content: 'Nothing is playing.', ephemeral: true })
    return
  }
  queues.get(guildId)?.clear()
  cleanup(guildId)
  await interaction.reply('Stopped and disconnected.')
}

export async function handleQueue(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId!
  const queue = queues.get(guildId)
  const current = currentSongs.get(guildId)

  if ((!queue || queue.isEmpty()) && !current) {
    await interaction.reply({ content: 'The queue is empty.', ephemeral: true })
    return
  }

  const lines: string[] = []
  if (current) lines.push(`▶ **Now playing:** ${current}`)
  queue?.getAll().forEach((s, i) => lines.push(`**${i + 1}.** ${s.title}`))

  const embed = new EmbedBuilder()
    .setTitle('Current Queue')
    .setDescription(lines.join('\n'))
  await interaction.reply({ embeds: [embed] })
}

export async function handleNowPlaying(interaction: ChatInputCommandInteraction): Promise<void> {
  const current = currentSongs.get(interaction.guildId!)
  if (!current) {
    await interaction.reply({ content: 'Nothing is playing.', ephemeral: true })
    return
  }
  await interaction.reply({ content: `Now playing: **${current}**` })
}
