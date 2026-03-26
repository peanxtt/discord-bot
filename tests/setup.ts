import { vi } from 'vitest'

// Prevent actual Discord client login in any test
vi.mock('../src/client.ts', () => ({
  client: {
    login: vi.fn().mockResolvedValue('token'),
    on: vi.fn(),
    once: vi.fn(),
    destroy: vi.fn(),
    guilds: { cache: new Map() },
    channels: { cache: new Map() },
    commands: new Map(),
  },
}))

// Provide required env vars for all tests
process.env['BOT_TOKEN'] = 'test-token'
process.env['GUILD_ID'] = 'guild-123'
