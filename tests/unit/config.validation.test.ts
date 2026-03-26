import { describe, it, expect, beforeEach } from 'vitest'
import { initTestStorage, getTestDataDir } from '../helpers/testStorage'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// We'll test the Zod schema directly once config.ts is written
// For now test the contract: what does loadConfig accept/reject?

beforeEach(() => {
  initTestStorage()
})

describe('config.json schema — contract', () => {
  it('accepts a fully populated config', async () => {
    writeFileSync(
      join(getTestDataDir(), 'config.json'),
      JSON.stringify({
        WELCOME_CHANNEL_ID: 'ch-001',
        VERIFIED_ROLE_ID: 'role-001',
        MOD_LOG_CHANNEL_ID: 'ch-002',
        LEVEL_UP_CHANNEL_ID: 'ch-003',
      })
    )
    const { loadConfig } = await import('../../src/config.ts')
    expect(() => loadConfig()).not.toThrow()
  })

  it('throws on missing WELCOME_CHANNEL_ID', async () => {
    writeFileSync(
      join(getTestDataDir(), 'config.json'),
      JSON.stringify({ VERIFIED_ROLE_ID: 'role-001', MOD_LOG_CHANNEL_ID: 'ch-002', LEVEL_UP_CHANNEL_ID: 'ch-003' })
    )
    const { loadConfig } = await import('../../src/config.ts')
    expect(() => loadConfig()).toThrow()
  })
})

describe('config.json schema — boundaries', () => {
  it('throws on empty string channel ID', async () => {
    writeFileSync(
      join(getTestDataDir(), 'config.json'),
      JSON.stringify({
        WELCOME_CHANNEL_ID: '',
        VERIFIED_ROLE_ID: 'role-001',
        MOD_LOG_CHANNEL_ID: 'ch-002',
        LEVEL_UP_CHANNEL_ID: 'ch-003',
      })
    )
    const { loadConfig } = await import('../../src/config.ts')
    expect(() => loadConfig()).toThrow()
  })

  it('returns parsed config with correct shape', async () => {
    writeFileSync(
      join(getTestDataDir(), 'config.json'),
      JSON.stringify({
        WELCOME_CHANNEL_ID: 'ch-001',
        VERIFIED_ROLE_ID: 'role-001',
        MOD_LOG_CHANNEL_ID: 'ch-002',
        LEVEL_UP_CHANNEL_ID: 'ch-003',
      })
    )
    const { loadConfig } = await import('../../src/config.ts')
    const config = loadConfig()
    expect(config.WELCOME_CHANNEL_ID).toBe('ch-001')
    expect(config.VERIFIED_ROLE_ID).toBe('role-001')
  })
})
