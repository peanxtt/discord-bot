import { describe, it, expect, beforeEach, vi } from 'vitest'
import { resetDb } from '../helpers/testDb'
import { createMockInteraction } from '../helpers/mockInteraction'

// Import after resetDb sets TURSO_URL
let handleRulesAdd: (i: unknown) => Promise<void>
let handleRulesList: (i: unknown) => Promise<void>
let handleRulesRemove: (i: unknown) => Promise<void>
let handleRulesClear: (i: unknown) => Promise<void>

beforeEach(async () => {
  await resetDb()
  vi.resetModules()
  // Re-import to pick up fresh DB client
  const mod = await import('../../src/modules/rules/commands.ts?t=' + Date.now())
  handleRulesAdd = mod.handleRulesAdd
  handleRulesList = mod.handleRulesList
  handleRulesRemove = mod.handleRulesRemove
  handleRulesClear = mod.handleRulesClear
})

describe('/rules add — contract', () => {
  it('CONTRACT: added rule appears in /rules list', async () => {
    const add = createMockInteraction('rules', { subcommand: 'add', options: { text: 'No spam' } })
    await handleRulesAdd(add)

    const list = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(list)

    expect(list.reply).toHaveBeenCalledWith(
      expect.objectContaining({
        embeds: [expect.objectContaining({
          data: expect.objectContaining({ description: expect.stringContaining('No spam') }),
        })],
      })
    )
  })

  it('CONTRACT: multiple added rules all appear in the list', async () => {
    for (const text of ['No spam', 'Be kind', 'No NSFW']) {
      const add = createMockInteraction('rules', { subcommand: 'add', options: { text } })
      await handleRulesAdd(add)
    }

    const list = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(list)

    const call = (list.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
    const desc: string = call.embeds[0].data.description
    expect(desc).toContain('No spam')
    expect(desc).toContain('Be kind')
    expect(desc).toContain('No NSFW')
  })

  it('BEHAVIOUR: non-admin receives ephemeral permission error', async () => {
    const add = createMockInteraction('rules', { subcommand: 'add', options: { text: 'x' }, isAdmin: false })
    await handleRulesAdd(add)
    expect(add.reply).toHaveBeenCalledWith(
      expect.objectContaining({ ephemeral: true, content: expect.stringContaining('permission') })
    )
  })
})

describe('/rules remove — contract', () => {
  it('CONTRACT: removed rule no longer appears in list', async () => {
    const add = createMockInteraction('rules', { subcommand: 'add', options: { text: 'No spam' } })
    await handleRulesAdd(add)

    const remove = createMockInteraction('rules', { subcommand: 'remove', options: { number: 1 } })
    await handleRulesRemove(remove)

    const list = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(list)

    // list should show "no rules" message, not an embed
    expect(list.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('No rules') })
    )
  })

  it('CONTRACT: remaining rules preserve order after removal', async () => {
    for (const text of ['Rule A', 'Rule B', 'Rule C']) {
      await handleRulesAdd(createMockInteraction('rules', { subcommand: 'add', options: { text } }))
    }

    await handleRulesRemove(createMockInteraction('rules', { subcommand: 'remove', options: { number: 2 } }))

    const list = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(list)
    const desc: string = (list.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0].embeds[0].data.description
    expect(desc).toContain('Rule A')
    expect(desc).not.toContain('Rule B')
    expect(desc).toContain('Rule C')
  })

  it('BOUNDARY: remove index 0 (first rule) works', async () => {
    await handleRulesAdd(createMockInteraction('rules', { subcommand: 'add', options: { text: 'Only Rule' } }))
    const remove = createMockInteraction('rules', { subcommand: 'remove', options: { number: 1 } })
    await handleRulesRemove(remove)
    expect(remove.reply).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('removed') }))
  })

  it('BOUNDARY: out-of-range index replies with error, does not throw', async () => {
    await handleRulesAdd(createMockInteraction('rules', { subcommand: 'add', options: { text: 'Only Rule' } }))
    const remove = createMockInteraction('rules', { subcommand: 'remove', options: { number: 99 } })
    await expect(handleRulesRemove(remove)).resolves.not.toThrow()
    expect(remove.reply).toHaveBeenCalledWith(
      expect.objectContaining({ ephemeral: true, content: expect.stringContaining('No rule') })
    )
  })
})

describe('/rules list — boundaries', () => {
  it('BOUNDARY: list on zero rules shows helpful empty message', async () => {
    const list = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(list)
    expect(list.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('No rules') })
    )
  })
})

describe('/rules clear — contract', () => {
  it('CONTRACT: clear results in an empty list', async () => {
    await handleRulesAdd(createMockInteraction('rules', { subcommand: 'add', options: { text: 'Rule 1' } }))
    await handleRulesClear(createMockInteraction('rules', { subcommand: 'clear' }))

    const list = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(list)
    expect(list.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('No rules') })
    )
  })
})
