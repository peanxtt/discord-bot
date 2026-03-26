import { describe, it, expect, beforeEach, vi } from 'vitest'
import { resetStorage, getTestDataDir } from '../helpers/testStorage'
import { createMockMember } from '../helpers/mockMember'
import { createMockButtonInteraction } from '../helpers/mockInteraction'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

function writeConfig() {
  writeFileSync(
    join(getTestDataDir(), 'config.json'),
    JSON.stringify({
      WELCOME_CHANNEL_ID: 'welcome-channel',
      VERIFIED_ROLE_ID: 'verified-role',
      MOD_LOG_CHANNEL_ID: 'mod-log',
      LEVEL_UP_CHANNEL_ID: 'level-up',
    })
  )
}

beforeEach(() => {
  resetStorage()
  writeConfig()
  vi.resetModules()
})

describe('Onboarding — contract', () => {
  it('CONTRACT: welcome embed is sent to the configured channel on member join', async () => {
    const { handleMemberJoin } = await import('../../src/modules/onboarding/welcome.ts')
    const member = createMockMember({ id: 'new-member' })
    await handleMemberJoin(member)

    const channel = member.guild.channels.cache.get('welcome-channel') as unknown as { send: ReturnType<typeof vi.fn> }
    expect(channel.send).toHaveBeenCalledOnce()
    expect(channel.send).toHaveBeenCalledWith(
      expect.objectContaining({ embeds: expect.any(Array), components: expect.any(Array) })
    )
  })

  it('CONTRACT: welcome embed contains the member name', async () => {
    const { handleMemberJoin } = await import('../../src/modules/onboarding/welcome.ts')
    const member = createMockMember({ id: 'new-member', displayName: 'Alice' })
    await handleMemberJoin(member)

    const channel = member.guild.channels.cache.get('welcome-channel') as unknown as { send: ReturnType<typeof vi.fn> }
    const call = (channel.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    const embedTitle: string = call.embeds[0].data.title
    expect(embedTitle).toContain('Alice')
  })

  it('CONTRACT: welcome embed contains a verify button', async () => {
    const { handleMemberJoin } = await import('../../src/modules/onboarding/welcome.ts')
    const member = createMockMember({ id: 'new-member' })
    await handleMemberJoin(member)

    const channel = member.guild.channels.cache.get('welcome-channel') as unknown as { send: ReturnType<typeof vi.fn> }
    const call = (channel.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    expect(call.components).toHaveLength(1)
    expect(call.components[0].components[0].data.label).toContain("read the rules")
  })

  it('CONTRACT: verify button click assigns the verified role', async () => {
    const { handleVerifyButton } = await import('../../src/modules/onboarding/welcome.ts')
    const interaction = createMockButtonInteraction({
      customId: 'verify:member-abc',
      userId: 'user-xyz',
      memberId: 'member-abc',
    })
    await handleVerifyButton(interaction)

    const member = interaction.guild?.members.cache.get('member-abc') as unknown as { roles: { add: ReturnType<typeof vi.fn> } }
    expect(member.roles.add).toHaveBeenCalledWith('verified-role')
  })

  it('CONTRACT: verify button is disabled after being clicked', async () => {
    const { handleVerifyButton } = await import('../../src/modules/onboarding/welcome.ts')
    const interaction = createMockButtonInteraction({ customId: 'verify:member-abc', memberId: 'member-abc' })
    await handleVerifyButton(interaction)

    expect(interaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ components: expect.any(Array) })
    )
    const updatedComponents = (interaction.update as ReturnType<typeof vi.fn>).mock.calls[0]?.[0].components
    expect(updatedComponents[0].components[0].data.disabled).toBe(true)
  })
})

describe('Onboarding — boundaries', () => {
  it('BOUNDARY: already-verified member does not receive a second welcome', async () => {
    const { handleMemberJoin } = await import('../../src/modules/onboarding/welcome.ts')
    const member = createMockMember({ id: 'existing', hasRole: true, verifiedRoleId: 'verified-role' })
    await handleMemberJoin(member)

    const channel = member.guild.channels.cache.get('welcome-channel') as unknown as { send: ReturnType<typeof vi.fn> }
    expect(channel.send).not.toHaveBeenCalled()
  })
})

describe('Onboarding — behaviour', () => {
  it('BEHAVIOUR: verify button is associated with the joining member ID', async () => {
    const { handleMemberJoin } = await import('../../src/modules/onboarding/welcome.ts')
    const member = createMockMember({ id: 'member-999' })
    await handleMemberJoin(member)

    const channel = member.guild.channels.cache.get('welcome-channel') as unknown as { send: ReturnType<typeof vi.fn> }
    const call = (channel.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    const buttonCustomId: string = call.components[0].components[0].data.custom_id
    expect(buttonCustomId).toContain('member-999')
  })
})
