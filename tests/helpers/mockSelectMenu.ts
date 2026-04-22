import { vi } from 'vitest'
import type { StringSelectMenuInteraction } from 'discord.js'

export interface MockSelectMenuOptions {
  customId: string
  values: string[]
  userId?: string
  guildId?: string
  memberId?: string
  currentRoleIds?: string[]
}

export function createMockSelectMenuInteraction(opts: MockSelectMenuOptions): StringSelectMenuInteraction {
  const {
    customId,
    values,
    userId = 'user-123',
    guildId = 'guild-123',
    memberId = userId,
    currentRoleIds = [],
  } = opts

  const rolesCache = new Map(currentRoleIds.map(id => [id, { id }]))

  return {
    customId,
    values,
    guildId,
    user: { id: userId },
    member: {
      id: memberId,
      roles: {
        cache: rolesCache,
        add: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
      },
    },
    update: vi.fn().mockResolvedValue(undefined),
    reply: vi.fn().mockResolvedValue(undefined),
    replied: false,
    deferred: false,
    isStringSelectMenu: vi.fn().mockReturnValue(true),
    isChatInputCommand: vi.fn().mockReturnValue(false),
  } as unknown as StringSelectMenuInteraction
}
