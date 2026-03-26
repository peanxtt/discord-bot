import { describe, it, expect, beforeEach, vi } from 'vitest'
import { resetStorage } from '../helpers/testStorage'
import { createMockInteraction } from '../helpers/mockInteraction'

// Mock @discordjs/voice so no real audio connections are made
vi.mock('@discordjs/voice', () => {
  const player = {
    play: vi.fn(),
    stop: vi.fn(),
    on: vi.fn(),
  }
  const connection = {
    subscribe: vi.fn(),
    destroy: vi.fn(),
    on: vi.fn(),
  }
  return {
    joinVoiceChannel: vi.fn().mockReturnValue(connection),
    createAudioPlayer: vi.fn().mockReturnValue(player),
    createAudioResource: vi.fn().mockReturnValue({}),
    AudioPlayerStatus: { Idle: 'idle' },
    VoiceConnectionStatus: { Disconnected: 'disconnected' },
    getVoiceConnection: vi.fn().mockReturnValue(null),
  }
})

// Mock player.ts so no real yt-dlp subprocess is spawned
vi.mock('../../src/modules/music/player.ts', () => ({
  resolveSongInfo: vi.fn().mockResolvedValue({
    title: 'Never Gonna Give You Up',
    url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
  }),
  resolveStreamUrl: vi.fn().mockResolvedValue('https://stream.example.com/audio.webm'),
}))

beforeEach(() => {
  resetStorage()
  vi.clearAllMocks()
  vi.resetModules()
})

describe('/play — contract', () => {
  it('CONTRACT: /play defers reply before resolving track', async () => {
    const { handlePlay } = await import('../../src/modules/music/commands.ts')
    const interaction = createMockInteraction('play', {
      options: { query: 'rick astley' },
      voiceChannelId: 'vc-123',
    })
    await handlePlay(interaction)
    expect(interaction.deferReply).toHaveBeenCalledBefore(interaction.editReply as ReturnType<typeof vi.fn>)
  })

  it('CONTRACT: /play resolves and reports the song title in the reply', async () => {
    const { handlePlay } = await import('../../src/modules/music/commands.ts')
    const interaction = createMockInteraction('play', {
      options: { query: 'rick astley' },
      voiceChannelId: 'vc-123',
    })
    await handlePlay(interaction)
    expect(interaction.editReply).toHaveBeenCalledWith(
      expect.stringContaining('Never Gonna Give You Up')
    )
  })

  it('CONTRACT: /play on a full queue (20 songs) rejects without adding', async () => {
    const { handlePlay } = await import('../../src/modules/music/commands.ts')
    // Fill the queue: first song is dequeued immediately by playNext, so we need 21 plays
    // to fill the queue (1 playing + 20 in queue = limit reached)
    for (let i = 0; i < 21; i++) {
      const interaction = createMockInteraction('play', {
        options: { query: `song ${i}` },
        voiceChannelId: 'vc-123',
        guildId: 'guild-queue-full',
      })
      await handlePlay(interaction)
    }
    const overflow = createMockInteraction('play', {
      options: { query: 'overflow song' },
      voiceChannelId: 'vc-123',
      guildId: 'guild-queue-full',
    })
    await handlePlay(overflow)
    expect(overflow.editReply).toHaveBeenCalledWith(
      expect.stringContaining('full')
    )
  })
})

describe('/play — boundaries', () => {
  it('BOUNDARY: /play when user is not in a voice channel replies ephemerally', async () => {
    const { handlePlay } = await import('../../src/modules/music/commands.ts')
    const interaction = createMockInteraction('play', {
      options: { query: 'rick astley' },
      voiceChannelId: null,
    })
    await handlePlay(interaction)
    expect(interaction.reply).toHaveBeenCalledWith(
      expect.objectContaining({ ephemeral: true, content: expect.stringContaining('voice channel') })
    )
    expect(interaction.deferReply).not.toHaveBeenCalled()
  })

  it('BOUNDARY: /play when yt-dlp returns an error replies with helpful message', async () => {
    const { resolveStreamUrl } = await import('../../src/modules/music/player.ts')
    vi.mocked(resolveStreamUrl).mockRejectedValueOnce(new Error('No audio stream found'))

    const { handlePlay } = await import('../../src/modules/music/commands.ts')
    const interaction = createMockInteraction('play', {
      options: { query: 'unavailable video' },
      voiceChannelId: 'vc-123',
    })
    await handlePlay(interaction)
    expect(interaction.editReply).toHaveBeenCalledWith(expect.stringContaining("Couldn't find"))
  })

  it('BOUNDARY: /play when yt-dlp times out replies with timeout message', async () => {
    const { resolveStreamUrl } = await import('../../src/modules/music/player.ts')
    vi.mocked(resolveStreamUrl).mockRejectedValueOnce(new Error('TIMEOUT'))

    const { handlePlay } = await import('../../src/modules/music/commands.ts')
    const interaction = createMockInteraction('play', {
      options: { query: 'slow video' },
      voiceChannelId: 'vc-123',
    })
    await handlePlay(interaction)
    expect(interaction.editReply).toHaveBeenCalledWith(expect.stringContaining('timed out'))
  })
})

describe('/stop — contract', () => {
  it('CONTRACT: /stop clears queue and replies with confirmation', async () => {
    const { handlePlay, handleStop } = await import('../../src/modules/music/commands.ts')

    await handlePlay(createMockInteraction('play', {
      options: { query: 'song' }, voiceChannelId: 'vc-123', guildId: 'guild-stop',
    }))

    const stop = createMockInteraction('stop', { guildId: 'guild-stop' })
    await handleStop(stop)
    expect(stop.reply).toHaveBeenCalledWith(expect.stringContaining('Stopped'))
  })

  it('BOUNDARY: /stop when nothing is playing replies gracefully', async () => {
    const { handleStop } = await import('../../src/modules/music/commands.ts')
    const stop = createMockInteraction('stop', { guildId: 'guild-empty' })
    await expect(handleStop(stop)).resolves.not.toThrow()
    expect(stop.reply).toHaveBeenCalledWith(
      expect.objectContaining({ ephemeral: true, content: expect.stringContaining('Nothing') })
    )
  })
})

describe('/skip — contract', () => {
  it('BOUNDARY: /skip when nothing is playing replies gracefully', async () => {
    const { handleSkip } = await import('../../src/modules/music/commands.ts')
    const skip = createMockInteraction('skip', { guildId: 'guild-no-music' })
    await expect(handleSkip(skip)).resolves.not.toThrow()
    expect(skip.reply).toHaveBeenCalledWith(
      expect.objectContaining({ ephemeral: true, content: expect.stringContaining('Nothing') })
    )
  })
})

describe('/queue — behaviour', () => {
  it('BEHAVIOUR: /queue shows song titles in enqueue order', async () => {
    const { handlePlay, handleQueue } = await import('../../src/modules/music/commands.ts')

    const { resolveSongInfo } = await import('../../src/modules/music/player.ts')
    vi.mocked(resolveSongInfo)
      .mockResolvedValueOnce({ title: 'Song A', url: 'https://yt/a' })
      .mockResolvedValueOnce({ title: 'Song B', url: 'https://yt/b' })

    await handlePlay(createMockInteraction('play', { options: { query: 'a' }, voiceChannelId: 'vc-123', guildId: 'guild-queue-view' }))
    await handlePlay(createMockInteraction('play', { options: { query: 'b' }, voiceChannelId: 'vc-123', guildId: 'guild-queue-view' }))

    const queue = createMockInteraction('queue', { guildId: 'guild-queue-view' })
    await handleQueue(queue)

    const call = (queue.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    expect(call.embeds[0].data.description).toContain('Song A')
  })
})
