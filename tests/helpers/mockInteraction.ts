import { vi } from 'vitest'
import type { ChatInputCommandInteraction, ButtonInteraction, GuildMember } from 'discord.js'

export interface MockInteractionOptions {
  subcommand?: string
  options?: Record<string, string | number | boolean | { id: string; name: string } | null>
  isAdmin?: boolean
  userId?: string
  guildId?: string
  channelId?: string
  voiceChannelId?: string | null
  guildRoles?: Map<string, { id: string; name: string }>
  memberRoleIds?: string[]
}

export function createMockInteraction(
  commandName: string,
  opts: MockInteractionOptions = {}
): ChatInputCommandInteraction {
  const {
    subcommand,
    options = {},
    isAdmin = true,
    userId = 'user-123',
    guildId = 'guild-123',
    channelId = 'channel-123',
    voiceChannelId = null,
    guildRoles = new Map<string, { id: string; name: string }>(),
    memberRoleIds = [],
  } = opts

  const memberRolesCache = new Map(memberRoleIds.map(id => [id, { id }]))

  return {
    commandName,
    guildId,
    channelId,
    user: { id: userId, tag: 'TestUser#0001', toString: () => `<@${userId}>` },
    memberPermissions: { has: vi.fn().mockReturnValue(isAdmin) },
    guild: { roles: { cache: guildRoles } },
    member: {
      id: userId,
      displayName: 'TestUser',
      permissions: { has: vi.fn().mockReturnValue(isAdmin) },
      roles: {
        cache: memberRolesCache,
        add: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
      },
      voice: {
        channel: voiceChannelId
          ? { id: voiceChannelId, guild: { voiceAdapterCreator: vi.fn() } }
          : null,
      },
    } as unknown as GuildMember,
    options: {
      getSubcommand: vi.fn().mockReturnValue(subcommand ?? null),
      getString: vi.fn((name: string) => (options[name] as string | null | undefined) ?? null),
      getInteger: vi.fn((name: string) => (options[name] as number | null | undefined) ?? null),
      getNumber: vi.fn((name: string) => (options[name] as number | null | undefined) ?? null),
      getBoolean: vi.fn((name: string) => (options[name] as boolean | null | undefined) ?? null),
      getRole: vi.fn((name: string) => (options[name] as { id: string; name: string } | null | undefined) ?? null),
      getUser: vi.fn().mockReturnValue(null),
      getMember: vi.fn().mockReturnValue(null),
    },
    reply: vi.fn().mockResolvedValue(undefined),
    editReply: vi.fn().mockResolvedValue(undefined),
    followUp: vi.fn().mockResolvedValue(undefined),
    deferReply: vi.fn().mockResolvedValue(undefined),
    replied: false,
    deferred: false,
    isChatInputCommand: vi.fn().mockReturnValue(true),
    isButton: vi.fn().mockReturnValue(false),
  } as unknown as ChatInputCommandInteraction
}

export interface MockButtonOptions {
  customId: string
  userId?: string
  guildId?: string
  memberId?: string
}

export function createMockButtonInteraction(opts: MockButtonOptions): ButtonInteraction {
  const { customId, userId = 'user-123', guildId = 'guild-123', memberId = userId } = opts

  return {
    customId,
    guildId,
    user: { id: userId },
    member: {
      id: memberId,
      roles: { add: vi.fn().mockResolvedValue(undefined) },
    },
    guild: {
      members: {
        cache: new Map([[memberId, { id: memberId, roles: { add: vi.fn().mockResolvedValue(undefined) } }]]),
        fetch: vi.fn().mockResolvedValue({ id: memberId, roles: { add: vi.fn().mockResolvedValue(undefined) } }),
      },
    },
    component: { label: "I've read the rules", style: 3 },
    update: vi.fn().mockResolvedValue(undefined),
    reply: vi.fn().mockResolvedValue(undefined),
    isButton: vi.fn().mockReturnValue(true),
  } as unknown as ButtonInteraction
}
