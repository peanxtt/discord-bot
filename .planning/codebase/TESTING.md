# Testing Patterns

**Analysis Date:** 2026-04-07

The project uses Vitest with `globals: true` and a global setup file. Tests are split into `unit/` and `integration/` directories under `tests/`. Integration tests exercise real command handler logic against an isolated temp-directory data layer, while unit tests target pure logic (the queue data structure and config validation). There are no end-to-end tests and no mocking of the Discord.js API at the network level — instead, lightweight fake objects are constructed by factory helpers.

---

## Test Framework

**Runner:** Vitest 3.x
**Config:** `vitest.config.ts` (project root)
**Coverage provider:** `@vitest/coverage-v8`
**Assertion library:** Vitest built-in (`expect`)

**Run commands:**
```bash
pnpm test               # vitest run (single pass)
pnpm test:watch         # vitest (watch mode)
pnpm test:coverage      # vitest run --coverage
pnpm typecheck          # tsc --noEmit (type-check without running tests)
pnpm lint               # eslint src tests --ext .ts
```

---

## Coverage Thresholds

Defined in `vitest.config.ts`:
```typescript
coverage: {
  provider: 'v8',
  thresholds: { lines: 80, functions: 80, branches: 75 },
  exclude: ['tests/**', 'src/deploy-commands.ts', 'src/index.ts'],
}
```

`src/deploy-commands.ts` and `src/index.ts` are excluded because they are pure entry-point/bootstrap files. Tests directory is also excluded from coverage reporting.

---

## Test File Organization

**Location:** Separate `tests/` directory at project root — not co-located with source.

```
tests/
├── setup.ts                        # Global setup — runs before every test file
├── helpers/
│   ├── mockInteraction.ts          # Factory: ChatInputCommandInteraction + ButtonInteraction
│   ├── mockMember.ts               # Factory: GuildMember
│   ├── mockMessage.ts              # Factory: Message (defined, currently unused)
│   └── testStorage.ts              # Temp-dir isolation for DATA_DIR
├── unit/
│   ├── queue.test.ts               # Pure logic: SongQueue data structure
│   └── config.validation.test.ts  # Zod schema validation for config.json
└── integration/
    ├── rules.test.ts               # /rules add/list/remove/clear handlers end-to-end
    ├── onboarding.test.ts          # Member join and verify button handlers
    └── music.test.ts               # /play, /skip, /stop, /queue handlers with mocked voice
```

**Naming:** `<subject>.test.ts` — no `.spec.ts` variant used.

---

## Global Setup (`tests/setup.ts`)

Runs before every test file via `setupFiles` in `vitest.config.ts`:
```typescript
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
```

---

## Test Structure Pattern

All test files follow the same structure:
1. Module-level `vi.mock()` calls for heavy dependencies
2. `beforeEach` that resets storage and re-imports the module under test
3. `describe` blocks named with the command/feature and a category suffix
4. `it` descriptions prefixed with a semantic tag

**Category tags used in test names:**
- `CONTRACT:` — verifies observable behaviour that must always hold
- `BOUNDARY:` — edge cases and limit values
- `BEHAVIOUR:` — user-facing side effects

**Example from `tests/integration/rules.test.ts`:**
```typescript
describe('/rules add — contract', () => {
  it('CONTRACT: added rule appears in /rules list', async () => { ... })
  it('BEHAVIOUR: non-admin receives ephemeral permission error', async () => { ... })
})

describe('/rules remove — contract', () => {
  it('BOUNDARY: out-of-range index replies with error, does not throw', async () => { ... })
})
```

---

## Storage Isolation (`tests/helpers/testStorage.ts`)

Every integration test that touches the filesystem uses `resetStorage()` in `beforeEach`. This creates a fresh `mkdtemp` directory and sets `process.env['DATA_DIR']` to point at it, so `json-store.ts` writes to a throwaway location:

```typescript
export function resetStorage(): void {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
  }
  tempDir = mkdtempSync(join(tmpdir(), 'discord-bot-test-'))
  process.env['DATA_DIR'] = tempDir
}
```

`getTestDataDir()` is used when tests need to pre-populate files (e.g., writing `config.json` before calling `loadConfig()`):
```typescript
writeFileSync(
  join(getTestDataDir(), 'config.json'),
  JSON.stringify({ WELCOME_CHANNEL_ID: 'ch-001', ... })
)
```

---

## Dynamic Module Re-import Pattern

Integration tests use cache-busting dynamic imports in `beforeEach` to ensure each test gets a fresh module instance with the updated `DATA_DIR`:

**Rules and music tests:**
```typescript
beforeEach(async () => {
  resetStorage()
  const mod = await import('../../src/modules/rules/commands.ts?t=' + Date.now())
  handleRulesAdd = mod.handleRulesAdd
  // ...
})
```

**Onboarding and config tests:**
```typescript
beforeEach(() => {
  resetStorage()
  vi.resetModules()
})

it('...', async () => {
  const { loadConfig } = await import('../../src/config.ts')
  // ...
})
```

Two different approaches are used: the `?t=Date.now()` cache-buster and `vi.resetModules()` + per-test import. This is an inconsistency — both achieve the same goal.

---

## Mocking

**Framework:** `vi.mock()` from Vitest

**What is mocked:**
- `src/client.ts` — globally in `tests/setup.ts` to prevent Discord login
- `@discordjs/voice` — in `music.test.ts` to avoid real audio connections
- `src/modules/music/player.ts` — in `music.test.ts` to avoid spawning `yt-dlp`

**Voice mock pattern (`tests/integration/music.test.ts`):**
```typescript
vi.mock('@discordjs/voice', () => {
  const player = { play: vi.fn(), stop: vi.fn(), on: vi.fn() }
  const connection = { subscribe: vi.fn(), destroy: vi.fn(), on: vi.fn() }
  return {
    joinVoiceChannel: vi.fn().mockReturnValue(connection),
    createAudioPlayer: vi.fn().mockReturnValue(player),
    createAudioResource: vi.fn().mockReturnValue({}),
    AudioPlayerStatus: { Idle: 'idle' },
    VoiceConnectionStatus: { Disconnected: 'disconnected' },
    getVoiceConnection: vi.fn().mockReturnValue(null),
  }
})
```

**Player mock with per-test overrides:**
```typescript
vi.mock('../../src/modules/music/player.ts', () => ({
  resolveSongInfo: vi.fn().mockResolvedValue({ title: 'Never Gonna Give You Up', url: '...' }),
  resolveStreamUrl: vi.fn().mockResolvedValue('https://stream.example.com/audio.webm'),
}))

// Per-test override:
vi.mocked(resolveStreamUrl).mockRejectedValueOnce(new Error('TIMEOUT'))
```

**What is NOT mocked:**
- `src/storage/json-store.ts` — real filesystem writes, isolated via temp dir
- `src/modules/rules/storage.ts` — exercises the real read/write path
- `src/config.ts` — real Zod validation against real temp files

---

## Mock Object Factories (`tests/helpers/`)

**`createMockInteraction(commandName, opts)`** — returns a `ChatInputCommandInteraction` fake:
- Defaults: `isAdmin = true`, `guildId = 'guild-123'`, `userId = 'user-123'`
- Supports `voiceChannelId` for music commands
- All Discord reply methods (`reply`, `editReply`, `deferReply`, `followUp`) are `vi.fn()` mocks

```typescript
const interaction = createMockInteraction('rules', {
  subcommand: 'add',
  options: { text: 'No spam' },
  isAdmin: false,
})
```

**`createMockButtonInteraction(opts)`** — returns a `ButtonInteraction` fake with a pre-populated `guild.members.cache`.

**`createMockMember(opts)`** — returns a `GuildMember` fake with a `guild.channels.cache` containing a `welcome-channel` entry whose `send` is a `vi.fn()`.

**`createMockMessage(opts)`** — defined in `tests/helpers/mockMessage.ts` but not imported by any current test.

---

## Assertion Patterns

**Standard equality:**
```typescript
expect(q.isEmpty()).toBe(true)
expect(q.dequeue()).toEqual(song(1))
```

**Mock call assertions:**
```typescript
expect(interaction.reply).toHaveBeenCalledWith(
  expect.objectContaining({ ephemeral: true, content: expect.stringContaining('permission') })
)
expect(channel.send).toHaveBeenCalledOnce()
```

**Negative assertions:**
```typescript
expect(channel.send).not.toHaveBeenCalled()
expect(interaction.deferReply).not.toHaveBeenCalled()
```

**Order assertion (Vitest extended matchers):**
```typescript
expect(interaction.deferReply).toHaveBeenCalledBefore(interaction.editReply as ReturnType<typeof vi.fn>)
```

**Error/no-throw:**
```typescript
expect(() => loadConfig()).not.toThrow()
expect(() => loadConfig()).toThrow()
await expect(handleStop(stop)).resolves.not.toThrow()
```

**Accessing mock call arguments directly:**
```typescript
const call = (list.reply as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
const desc: string = call.embeds[0].data.description
expect(desc).toContain('No spam')
```

---

## Unit Tests

**`tests/unit/queue.test.ts`** — pure logic, no mocking needed:
- Factory function `song(n)` creates test fixtures inline
- Two `describe` blocks: `Queue — contract` and `Queue — boundaries`
- Tests FIFO order, capacity limit (max 20), null returns, copy semantics of `getAll()`

**`tests/unit/config.validation.test.ts`** — exercises Zod schema:
- Uses `initTestStorage()` in `beforeEach` to get a clean `DATA_DIR`
- Writes JSON files directly to temp dir, then imports `loadConfig` dynamically
- Tests both `config.json schema — contract` and `config.json schema — boundaries`

---

## Gaps and Issues

- **`mockMessage.ts` is dead code** — `tests/helpers/mockMessage.ts` exports `createMockMessage` but no test imports it. Likely stubbed for future message-counting/levelling features.
- **Two module reset strategies** — `?t=Date.now()` (rules, music) vs `vi.resetModules()` (onboarding, config). Both work but are inconsistent; future tests should standardise on `vi.resetModules()` + per-test dynamic import.
- **No snapshot tests** — embed content is asserted via `stringContaining` on `.data.description`. If embed structure changes, tests may still pass with misleading string matches.
- **No coverage for `src/index.ts` or `src/deploy-commands.ts`** — correctly excluded but there is also no smoke/integration test for the boot sequence or command registration path.
- **No test for `src/storage/json-store.ts` directly** — the write queue and `drainWriteQueue` are exercised only indirectly through the rules integration tests; concurrent-write behaviour is untested.
- **`music.test.ts` uses `vi.clearAllMocks()` and `vi.resetModules()` together** — `clearAllMocks` resets call history but not the mock implementation, while `resetModules` purges the module registry. The combination is correct but the intent differs from the simpler onboarding pattern.

---

*Testing analysis: 2026-04-07*
