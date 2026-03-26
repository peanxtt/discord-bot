import { vi } from 'vitest'
import type { Message } from 'discord.js'

export interface MockMessageOptions {
  content?: string
  authorId?: string
  isBot?: boolean
  guildId?: string
  channelId?: string
}

export function createMockMessage(opts: MockMessageOptions = {}): Message {
  const {
    content = 'hello',
    authorId = 'user-123',
    isBot = false,
    guildId = 'guild-123',
    channelId = 'channel-123',
  } = opts

  return {
    content,
    guildId,
    channelId,
    author: { id: authorId, bot: isBot },
    member: {
      id: authorId,
      voice: { channel: null },
    },
    reply: vi.fn().mockResolvedValue(undefined),
  } as unknown as Message
}
