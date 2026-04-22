import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { GuildMember } from 'discord.js'
import { resetDb } from '../helpers/testDb'
import { createMockInteraction } from '../helpers/mockInteraction'
import { createMockSelectMenuInteraction } from '../helpers/mockSelectMenu'

let handleRolesMenu: (i: unknown) => Promise<void>
let handleRolesSelect: (i: unknown) => Promise<void>
let handleConfigAdd: (i: unknown) => Promise<void>
let handleConfigRemove: (i: unknown) => Promise<void>
let handleConfigList: (i: unknown) => Promise<void>

const ROLE_A = { id: 'role-aaa', name: 'Gamer' }
const ROLE_B = { id: 'role-bbb', name: 'Artist' }

function makeGuildRoles(...roles: { id: string; name: string }[]) {
  return new Map(roles.map(r => [r.id, r]))
}

beforeEach(async () => {
  await resetDb()
  vi.resetModules()
  const mod = await import('../../src/modules/roles/commands.ts?t=' + Date.now())
  handleRolesMenu = mod.handleRolesMenu
  handleRolesSelect = mod.handleRolesSelect
  handleConfigAdd = mod.handleConfigAdd
  handleConfigRemove = mod.handleConfigRemove
  handleConfigList = mod.handleConfigList
})

// ---------------------------------------------------------------------------
// /roles-config add
// ---------------------------------------------------------------------------

describe('/roles-config add — contract', () => {
  it('CONTRACT: added role ID appears in readAssignableRoles', async () => {
    const add = createMockInteraction('roles-config', {
      subcommand: 'add',
      options: { role: ROLE_A },
      guildRoles: makeGuildRoles(ROLE_A),
    })
    await handleConfigAdd(add)

    const list = createMockInteraction('roles-config', {
      subcommand: 'list',
      guildRoles: makeGuildRoles(ROLE_A),
    })
    await handleConfigList(list)

    expect(list.reply).toHaveBeenCalledWith(
      expect.objectContaining({
        embeds: [expect.objectContaining({
          data: expect.objectContaining({ description: expect.stringContaining(ROLE_A.id) }),
        })],
      })
    )
  })

  it('BOUNDARY: adding a duplicate role does not create duplicates in storage', async () => {
    const opts = { subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A) }
    await handleConfigAdd(createMockInteraction('roles-config', opts))
    await handleConfigAdd(createMockInteraction('roles-config', opts))

    const { readAssignableRoles } = await import('../../src/modules/roles/storage.ts?t=' + Date.now())
    const ids = await readAssignableRoles('guild-123')
    expect(ids.filter((id: string) => id === ROLE_A.id)).toHaveLength(1)
  })

  it('BEHAVIOUR: duplicate add replies with "already in the list"', async () => {
    const opts = { subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A) }
    await handleConfigAdd(createMockInteraction('roles-config', opts))
    const second = createMockInteraction('roles-config', opts)
    await handleConfigAdd(second)
    expect(second.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('already') })
    )
  })
})

// ---------------------------------------------------------------------------
// /roles-config remove
// ---------------------------------------------------------------------------

describe('/roles-config remove — contract', () => {
  it('CONTRACT: removed role ID is gone from readAssignableRoles', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    await handleConfigRemove(createMockInteraction('roles-config', {
      subcommand: 'remove', options: { role: ROLE_A },
    }))

    const { readAssignableRoles } = await import('../../src/modules/roles/storage.ts?t=' + Date.now())
    expect(await readAssignableRoles('guild-123')).not.toContain(ROLE_A.id)
  })

  it('BOUNDARY: removing a non-present role does not throw', async () => {
    const remove = createMockInteraction('roles-config', {
      subcommand: 'remove', options: { role: ROLE_A },
    })
    await expect(handleConfigRemove(remove)).resolves.not.toThrow()
    expect(remove.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('was not in the list') })
    )
  })
})

// ---------------------------------------------------------------------------
// /roles-config list
// ---------------------------------------------------------------------------

describe('/roles-config list — boundaries', () => {
  it('BOUNDARY: list with no configured roles shows empty message', async () => {
    const list = createMockInteraction('roles-config', { subcommand: 'list', guildRoles: new Map() })
    await handleConfigList(list)
    expect(list.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('No self-assignable roles configured') })
    )
  })

  it('BOUNDARY: stale role ID (not in guild cache) shown as unknown in list', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    // List with empty guild roles cache — ROLE_A is now stale
    const list = createMockInteraction('roles-config', { subcommand: 'list', guildRoles: new Map() })
    await handleConfigList(list)

    const call = (list.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    const desc: string = call.embeds[0].data.description
    expect(desc).toContain('Unknown role')
    expect(desc).toContain(ROLE_A.id)
  })
})

// ---------------------------------------------------------------------------
// /roles menu
// ---------------------------------------------------------------------------

describe('/roles menu — contract', () => {
  it('BOUNDARY: /roles with empty configured list replies with no components', async () => {
    const menu = createMockInteraction('roles', { guildRoles: makeGuildRoles(ROLE_A) })
    await handleRolesMenu(menu)
    expect(menu.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('No self-assignable roles') })
    )
    const call = (menu.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    expect(call.components).toBeUndefined()
  })

  it('CONTRACT: /roles shows select menu after roles are configured', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    const menu = createMockInteraction('roles', { guildRoles: makeGuildRoles(ROLE_A) })
    await handleRolesMenu(menu)

    const call = (menu.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    expect(call.components).toHaveLength(1)
    expect(call.ephemeral).toBe(true)
  })

  it('BOUNDARY: stale role ID filtered from select menu options', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_B }, guildRoles: makeGuildRoles(ROLE_A, ROLE_B),
    }))

    // Guild cache only has ROLE_B now — ROLE_A is stale
    const menu = createMockInteraction('roles', { guildRoles: makeGuildRoles(ROLE_B) })
    await handleRolesMenu(menu)

    const call = (menu.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    const selectMenu = call.components[0].components[0]
    const optionValues: string[] = selectMenu.options.map((o: { data: { value: string } }) => o.data.value)
    expect(optionValues).not.toContain(ROLE_A.id)
    expect(optionValues).toContain(ROLE_B.id)
  })

  it('BEHAVIOUR: currently-held roles shown with ✓ prefix', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    const menu = createMockInteraction('roles', {
      guildRoles: makeGuildRoles(ROLE_A),
      memberRoleIds: [ROLE_A.id],
    })
    await handleRolesMenu(menu)

    const call = (menu.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    const selectMenu = call.components[0].components[0]
    const heldOption = selectMenu.options.find((o: { data: { label: string; value: string } }) => o.data.label.startsWith('✓'))
    expect(heldOption).toBeDefined()
    expect(heldOption.data.value).toBe(ROLE_A.id)
  })
})

// ---------------------------------------------------------------------------
// Select menu submission
// ---------------------------------------------------------------------------

describe('roles:select — contract', () => {
  it('CONTRACT: selecting a new role calls member.roles.add', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    const select = createMockSelectMenuInteraction({
      customId: 'roles:select',
      values: [ROLE_A.id],
      currentRoleIds: [],
    })
    await handleRolesSelect(select)

    expect((select.member as GuildMember).roles.add).toHaveBeenCalledWith([ROLE_A.id])
  })

  it('CONTRACT: deselecting a held role calls member.roles.remove', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    const select = createMockSelectMenuInteraction({
      customId: 'roles:select',
      values: [],
      currentRoleIds: [ROLE_A.id],
    })
    await handleRolesSelect(select)

    expect((select.member as GuildMember).roles.remove).toHaveBeenCalledWith([ROLE_A.id])
  })

  it('CONTRACT: empty values (full deselect) removes all assignable roles held', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A, ROLE_B),
    }))
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_B }, guildRoles: makeGuildRoles(ROLE_A, ROLE_B),
    }))

    const select = createMockSelectMenuInteraction({
      customId: 'roles:select',
      values: [],
      currentRoleIds: [ROLE_A.id, ROLE_B.id],
    })
    await handleRolesSelect(select)

    const removedIds = ((select.member as GuildMember).roles.remove as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as string[]
    expect(removedIds).toContain(ROLE_A.id)
    expect(removedIds).toContain(ROLE_B.id)
  })

  it('BEHAVIOUR: no changes made when selection matches current roles', async () => {
    await handleConfigAdd(createMockInteraction('roles-config', {
      subcommand: 'add', options: { role: ROLE_A }, guildRoles: makeGuildRoles(ROLE_A),
    }))

    const select = createMockSelectMenuInteraction({
      customId: 'roles:select',
      values: [ROLE_A.id],
      currentRoleIds: [ROLE_A.id],
    })
    await handleRolesSelect(select)

    expect((select.member as GuildMember).roles.add).not.toHaveBeenCalled()
    expect((select.member as GuildMember).roles.remove).not.toHaveBeenCalled()
    expect(select.update).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'No changes made.' })
    )
  })
})
