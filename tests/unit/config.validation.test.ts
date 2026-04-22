import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const VALID_ENV: Record<string, string> = {
  BOT_TOKEN: 'test-token',
  GUILD_ID: 'guild-123',
  CLIENT_ID: 'client-123',
  TURSO_URL: 'file:./data/local.db',
  WELCOME_CHANNEL_ID: 'ch-welcome',
  VERIFIED_ROLE_ID: 'role-verified',
  MOD_LOG_CHANNEL_ID: 'ch-modlog',
  LEVEL_UP_CHANNEL_ID: 'ch-levelup',
}

beforeEach(() => {
  // Prevent process.exit from killing the test runner; make it throw instead
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`process.exit(${code})`)
  })
  // Reset all relevant env vars before each test
  for (const key of Object.keys(VALID_ENV)) {
    delete process.env[key]
  }
  vi.resetModules()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function setEnv(overrides: Record<string, string | undefined> = {}) {
  const merged = { ...VALID_ENV, ...overrides }
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
}

describe('loadEnv — contract', () => {
  it('CONTRACT: returns parsed env when all required vars are present', async () => {
    setEnv()
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    const env = loadEnv()
    expect(env.BOT_TOKEN).toBe('test-token')
    expect(env.TURSO_URL).toBe('file:./data/local.db')
    expect(env.WELCOME_CHANNEL_ID).toBe('ch-welcome')
    expect(env.VERIFIED_ROLE_ID).toBe('role-verified')
  })

  it('CONTRACT: TURSO_AUTH_TOKEN is optional', async () => {
    setEnv({ TURSO_AUTH_TOKEN: undefined })
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    expect(() => loadEnv()).not.toThrow()
    const env = loadEnv()
    expect(env.TURSO_AUTH_TOKEN).toBeUndefined()
  })
})

describe('loadEnv — boundaries', () => {
  it('BOUNDARY: exits when BOT_TOKEN is missing', async () => {
    setEnv({ BOT_TOKEN: undefined })
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    expect(() => loadEnv()).toThrow('process.exit(1)')
  })

  it('BOUNDARY: exits when TURSO_URL is missing', async () => {
    setEnv({ TURSO_URL: undefined })
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    expect(() => loadEnv()).toThrow('process.exit(1)')
  })

  it('BOUNDARY: exits when WELCOME_CHANNEL_ID is missing', async () => {
    setEnv({ WELCOME_CHANNEL_ID: undefined })
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    expect(() => loadEnv()).toThrow('process.exit(1)')
  })

  it('BOUNDARY: exits on empty string BOT_TOKEN', async () => {
    setEnv({ BOT_TOKEN: '' })
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    expect(() => loadEnv()).toThrow('process.exit(1)')
  })

  it('BOUNDARY: exits on empty string WELCOME_CHANNEL_ID', async () => {
    setEnv({ WELCOME_CHANNEL_ID: '' })
    const { loadEnv } = await import('../../src/config.ts?t=' + Date.now())
    expect(() => loadEnv()).toThrow('process.exit(1)')
  })
})
