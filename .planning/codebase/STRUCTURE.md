# Codebase Structure

**Analysis Date:** 2026-04-07

The project is a TypeScript Discord bot run directly by Bun (no compile step). Source code lives entirely under `src/`, organized as a flat entry point plus a `modules/` directory of feature slices and a `storage/` utility. Tests mirror the source structure with separate `unit/` and `integration/` directories and a shared `helpers/` layer. Persistent data is written to `data/` (mounted volume in production, temp dir in tests).

---

## Directory Layout

```
discord-bot/
├── src/
│   ├── index.ts              # Bot entry point — module registration + login
│   ├── client.ts             # discord.js Client singleton
│   ├── config.ts             # Env + config.json validation (Zod)
│   ├── deploy-commands.ts    # One-shot slash command registration script
│   ├── modules/
│   │   ├── music/
│   │   │   ├── index.ts      # registerMusicModule() + musicCommands export
│   │   │   ├── commands.ts   # handlePlay/Skip/Stop/Queue/NowPlaying + in-memory state Maps
│   │   │   ├── player.ts     # yt-dlp-wrap wrappers: resolveSongInfo, resolveStreamUrl
│   │   │   └── queue.ts      # SongQueue interface + createQueue() factory
│   │   ├── onboarding/
│   │   │   ├── index.ts      # registerOnboardingModule() — wires GuildMemberAdd + button events
│   │   │   └── welcome.ts    # handleMemberJoin(), handleVerifyButton()
│   │   └── rules/
│   │       ├── index.ts      # registerRulesModule() + rulesCommand SlashCommandBuilder
│   │       ├── commands.ts   # handleRulesAdd/List/Remove/Clear
│   │       └── storage.ts    # readRules(guildId), writeRules(guildId, rules)
│   └── storage/
│       └── json-store.ts     # readJson<T>(), writeJson<T>(), drainWriteQueue()
├── tests/
│   ├── setup.ts              # Global Vitest setup: mock client, inject env vars
│   ├── helpers/
│   │   ├── mockInteraction.ts  # createMockInteraction(), createMockButtonInteraction()
│   │   ├── mockMember.ts       # createMockMember()
│   │   ├── mockMessage.ts      # (helper for future message-based tests)
│   │   └── testStorage.ts      # initTestStorage(), resetStorage(), getTestDataDir()
│   ├── unit/
│   │   ├── queue.test.ts       # SongQueue contract + boundary tests
│   │   └── config.validation.test.ts
│   └── integration/
│       ├── rules.test.ts       # /rules add/list/remove/clear handler tests
│       ├── onboarding.test.ts  # handleMemberJoin + handleVerifyButton tests
│       └── music.test.ts       # handlePlay/Stop/Skip/Queue handler tests
├── data/
│   └── .gitkeep              # Placeholder — actual JSON files written at runtime
├── docs/
│   ├── handoff-2026-03-26.md
│   └── superpowers/
│       ├── plans/
│       └── specs/
├── .planning/
│   └── codebase/             # GSD mapper output (ARCHITECTURE.md, STRUCTURE.md, …)
├── Dockerfile                # Bun + Alpine; installs yt-dlp, ffmpeg, python3
├── fly.toml                  # Fly.io deploy config; mounts bot_data volume to /app/data
├── package.json              # ESM, scripts, dependencies
├── pnpm-lock.yaml            # Lockfile (pnpm used for lock; Bun used for runtime)
├── tsconfig.json
├── vitest.config.ts
└── .eslintrc.json
```

---

## Directory Purposes

**`src/`:**
- Purpose: All application source code
- Contains: Entry point, client singleton, config loader, deploy script, feature modules, storage layer

**`src/modules/`:**
- Purpose: Feature-scoped slices; each module is self-contained with its own registration function, command builders, handlers, and (if needed) storage adapter
- Contains: `music/`, `onboarding/`, `rules/`
- Key convention: Every module exports a `registerXxxModule(client: Client): void` function from its `index.ts`; music and rules modules also export command builders for use in `deploy-commands.ts`

**`src/modules/music/`:**
- Purpose: Voice-channel music playback via YouTube
- Key files: `commands.ts` (stateful — holds four module-level Maps), `player.ts` (yt-dlp subprocess), `queue.ts` (pure data structure)

**`src/modules/onboarding/`:**
- Purpose: Member join flow — welcome embed + verify button → role assignment
- Key files: `welcome.ts` (two handler functions), `index.ts` (event wiring)

**`src/modules/rules/`:**
- Purpose: Guild rule management with admin-only write access
- Key files: `commands.ts` (four CRUD handlers), `storage.ts` (guild-keyed JSON adapter), `index.ts` (command builder + registration)

**`src/storage/`:**
- Purpose: Single shared I/O abstraction; all JSON reads and atomic writes go through here
- Key files: `json-store.ts`

**`tests/helpers/`:**
- Purpose: Shared test fixtures and mock factories; imported by both unit and integration tests
- Key files: `mockInteraction.ts` (slash command + button mocks), `mockMember.ts`, `testStorage.ts` (temp-dir isolation)

**`tests/unit/`:**
- Purpose: Pure logic tests with no Discord client or file I/O (queue data structure, config schema)

**`tests/integration/`:**
- Purpose: Handler-level tests that exercise full command logic including file I/O; Discord API calls are mocked via Vitest `vi.mock`, file I/O uses a real temp directory

**`data/`:**
- Purpose: Runtime JSON storage — `rules.json` (per-guild rules), `config.json` (bot channel/role IDs)
- Generated: Yes (written at runtime)
- Committed: No (only `.gitkeep`); mounted as a Fly.io Volume in production

---

## Key File Locations

**Entry Points:**
- `src/index.ts`: Bot process — registers modules and calls `client.login()`
- `src/deploy-commands.ts`: Slash command registration — run once with `bun run deploy-commands`

**Configuration:**
- `src/config.ts`: `loadEnv()` reads process.env; `loadConfig()` reads `data/config.json`
- `.env.example`: Documents required env vars (`BOT_TOKEN`, `GUILD_ID`, `CLIENT_ID`)
- `data/config.json`: Runtime config file (not committed) — holds `WELCOME_CHANNEL_ID`, `VERIFIED_ROLE_ID`, `MOD_LOG_CHANNEL_ID`, `LEVEL_UP_CHANNEL_ID`

**Core Logic:**
- `src/modules/music/commands.ts`: All music command handlers; owns the per-guild in-memory Maps
- `src/modules/rules/commands.ts`: Rules CRUD handlers
- `src/modules/onboarding/welcome.ts`: Member join and verify button handlers
- `src/storage/json-store.ts`: Atomic write-queue engine

**Testing:**
- `vitest.config.ts`: Test config — globals, setup file, coverage thresholds (80% lines/functions, 75% branches)
- `tests/setup.ts`: Global mock for `src/client.ts` and env var injection
- `tests/helpers/testStorage.ts`: `resetStorage()` — call in `beforeEach` to redirect DATA_DIR to a fresh temp dir

---

## Naming Conventions

**Files:**
- `index.ts` in each module: registration function + command builder exports
- `commands.ts`: Interaction handler functions (`handleXxx`)
- `storage.ts` (rules module): Domain-specific read/write wrappers over `json-store.ts`
- `player.ts` (music module): External subprocess wrappers (`resolveSongInfo`, `resolveStreamUrl`)
- `queue.ts` (music module): Pure data structure
- Test files: `{feature}.test.ts`, placed under `tests/unit/` or `tests/integration/`
- Mock helpers: `mock{Thing}.ts` under `tests/helpers/`

**Functions:**
- Module registration: `registerXxxModule(client)` — verb + module name + "Module"
- Interaction handlers: `handleXxx(interaction)` — "handle" prefix
- Storage adapters: `readXxx(guildId)` / `writeXxx(guildId, data)`

**Types/Interfaces:**
- Interfaces in PascalCase: `SongQueue`, `Song`, `BotConfig`, `BotEnv`
- Zod inferred types via `z.infer<typeof schema>`: `BotConfig`, `BotEnv`

---

## Where to Add New Code

**New feature module (e.g., leveling):**
- Create directory: `src/modules/leveling/`
- Files to add: `index.ts` (export `registerLevelingModule(client)`), `commands.ts` (handlers), `storage.ts` if persistence needed
- Wire up in: `src/index.ts` — call `registerLevelingModule(client)`
- Register commands in: `src/deploy-commands.ts` — add command builders to `commands` array

**New slash command within an existing module:**
- Add subcommand to the `SlashCommandBuilder` in the module's `index.ts`
- Add handler function to the module's `commands.ts`
- Add entry to the handler dispatch map in the module's `index.ts`
- Re-run `bun run deploy-commands` to push the updated command schema to Discord

**New persistent data:**
- Add a storage adapter file (e.g., `src/modules/leveling/storage.ts`) that calls `readJson<T>` and `writeJson<T>` from `src/storage/json-store.ts`
- Use a unique filename per domain (e.g., `levels.json`) — all files land in `data/`

**New utility/shared helper:**
- Place in `src/storage/` if it's I/O related, or create `src/utils/` for general helpers
- Keep modules independent — do not import between modules; share only through `src/storage/` or `src/config.ts`

**New tests:**
- Unit test (pure logic, no I/O): `tests/unit/{thing}.test.ts`
- Integration test (handler with mocked Discord API + real temp-dir I/O): `tests/integration/{module}.test.ts`
- Call `resetStorage()` in `beforeEach` for any test touching `readJson`/`writeJson`
- Use `createMockInteraction()` from `tests/helpers/mockInteraction.ts` for slash command tests

---

## Special Directories

**`data/`:**
- Purpose: JSON persistence (rules, config)
- Generated: Yes — created at runtime by `json-store.ts`
- Committed: No (`.gitignore`d); only `.gitkeep` is committed
- Production: Fly.io Volume mounted at `/app/data` (persists across deploys)

**`.planning/`:**
- Purpose: GSD planning documents (codebase maps, phase plans)
- Generated: By GSD mapper/planner agents
- Committed: Yes

**`docs/`:**
- Purpose: Design specs, session handoffs, brainstorm outputs
- Generated: Manually / by AI sessions
- Committed: Yes
