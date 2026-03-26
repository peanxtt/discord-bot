import { vi } from 'vitest'
import type { GuildMember } from 'discord.js'

export interface MockMemberOptions {
  id?: string
  displayName?: string
  hasRole?: boolean
  verifiedRoleId?: string
}

export function createMockMember(opts: MockMemberOptions = {}): GuildMember {
  const { id = 'member-123', displayName = 'TestMember', hasRole = false, verifiedRoleId = 'role-456' } = opts

  return {
    id,
    displayName,
    user: { id, tag: `${displayName}#0001` },
    roles: {
      cache: new Map(hasRole ? [[verifiedRoleId, { id: verifiedRoleId }]] : []),
      add: vi.fn().mockResolvedValue(undefined),
    },
    guild: {
      channels: {
        cache: new Map([
          ['welcome-channel', {
            id: 'welcome-channel',
            isTextBased: () => true,
            send: vi.fn().mockResolvedValue({ id: 'msg-123' }),
          }],
        ]),
      },
    },
    voice: { channel: null },
  } as unknown as GuildMember
}
