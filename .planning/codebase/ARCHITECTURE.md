# Architecture

**Analysis Date:** 2026-04-07

The bot follows a **module-registration pattern** built on top of discord.js v14. A single shared `Client` instance is created once in `src/client.ts` and passed to each feature module at startup. Each module registers its own Discord event listeners directly on the client; there is no central router or command registry at runtime. All persistent state is stored as JSON files on a mounted volume via a serialized write queue in `src/storage/json-store.ts`. There are no databases or external services beyond the Discord API and yt-dlp for audio resolution.

---

## Pattern Overview

**Overall:** Event-driven module registration with shared client

**Key Characteristics:**
- One `Client` instance shared across all modules (created in `src/client.ts`, passed by reference)
- Modules self-register event listeners via `registerXxxModule(client)` functions
- No dependency injection framework — modules import directly from `src/storage/` and `src/config.ts`
- Slash commands are registered out-of-band via a standalone `src/deploy-commands.ts` script (not the bot process)
- Per-guild state stored in in-memory `Map`s for music; JSON files on disk for rules

---

## Layers

**Entry Point:**
- Purpose: Bootstraps the bot — loads env, registers modules, logs in
- Location: `src/index.ts`
- Contains: Module registration calls, global error handlers, SIGTERM graceful shutdown
- Depends on: `src/client.ts`, `src/config.ts`, all module `index.ts` files, `src/storage/json-store.ts`
- Used by: Process start (`bun run src/index.ts`)

**Client Layer:**
- Purpose: Constructs the discord.js `Client` with required gateway intents
- Location: `src/client.ts`
- Contains: Single exported `client` constant
- Depends on: `discord.js`
- Used by: `src/index.ts`, all module `index.ts` files

**Configuration Layer:**
- Purpose: Validates and exposes environment variables and the `data/config.json` file
- Location: `src/config.ts`
- Contains: `loadEnv()` (Zod-validated process.env), `loadConfig()` (Zod-validated JSON file)
- Depends on: `zod`, `src/storage/json-store.ts`
- Used by: `src/index.ts`, `src/modules/onboarding/welcome.ts`

**Module Layer:**
- Purpose: Self-contained feature units — each registers event listeners and exposes command definitions
- Location: `src/modules/{music,onboarding,rules}/`
- Contains: `index.ts` (registration + command builder exports), domain handlers, module-local storage adapters
- Depends on: `src/storage/json-store.ts`, `src/config.ts`, `discord.js`, `@discordjs/voice`
- Used by: `src/index.ts`, `src/deploy-commands.ts`

**Storage Layer:**
- Purpose: Atomic JSON file I/O with per-file write-queue serialization
- Location: `src/storage/json-store.ts`
- Contains: `readJson<T>()`, `writeJson<T>()`, `drainWriteQueue()`
- Depends on: `write-file-atomic`, Node.js `fs`
- Used by: `src/config.ts`, `src/modules/rules/storage.ts`

---

## Data Flow

**Slash Command (Rules example):**

1. User invokes `/rules add text:"No spam"` in Discord
2. Discord sends an `InteractionCreate` event over the gateway WebSocket
3. discord.js fires the `Events.InteractionCreate` listener registered by `registerRulesModule()` in `src/modules/rules/index.ts`
4. Listener checks `isChatInputCommand()` and `commandName === 'rules'`, then reads `getSubcommand()`
5. Dispatches to `handleRulesAdd()` in `src/modules/rules/commands.ts`
6. `handleRulesAdd` checks `Administrator` permission via `interaction.memberPermissions`
7. Calls `readRules(guildId)` → `src/modules/rules/storage.ts` → `readJson('rules.json', {})` → synchronous `fs.readFileSync`
8. Pushes new rule, calls `writeRules(guildId, rules)` → `writeJson('rules.json', data)` → enqueues an atomic write via `write-file-atomic`
9. Calls `interaction.reply()` to acknowledge the command

**Button Interaction (Onboarding verify):**

1. New member joins a guild, firing `Events.GuildMemberAdd`
2. `registerOnboardingModule()` listener calls `handleMemberJoin(member)` in `src/modules/onboarding/welcome.ts`
3. `handleMemberJoin` calls `loadConfig()` to read `WELCOME_CHANNEL_ID` and `VERIFIED_ROLE_ID` from `data/config.json`
4. Sends an embed with a `ButtonBuilder` whose `customId` is `verify:{memberId}` to the welcome channel
5. User clicks the button, firing `Events.InteractionCreate`
6. Listener in `registerOnboardingModule()` checks `isButton()` and `customId.startsWith('verify:')`
7. Calls `handleVerifyButton(interaction)` which extracts `memberId` from `customId`, fetches the member, and calls `member.roles.add(VERIFIED_ROLE_ID)`
8. Calls `interaction.update()` to disable the button in the original message

**Music Playback (`/play`):**

1. User invokes `/play query:"rick astley"` from a voice channel
2. `registerMusicModule()` listener in `src/modules/music/index.ts` dispatches to `handlePlay()` in `src/modules/music/commands.ts`
3. `handlePlay` calls `interaction.deferReply()` (Discord requires a response within 3 s)
4. Calls `resolveSongInfo(query)` in `src/modules/music/player.ts` — spawns `yt-dlp-wrap` subprocess to retrieve title and URL, with a 30 s timeout via `Promise.race`
5. If no active player exists for the guild: calls `joinVoiceChannel()`, `createAudioPlayer()`, subscribes the player to the connection, stores all in module-level `Map`s keyed by `guildId`
6. Calls `resolveStreamUrl(url)` to obtain a direct audio stream URL (audio-only format, highest `abr`)
7. Calls `createAudioResource(streamUrl)` and `player.play(resource)`
8. On `AudioPlayerStatus.Idle`, `playNext()` dequeues the next `Song` and repeats from step 6
9. On `VoiceConnectionStatus.Disconnected`, `cleanup(guildId)` destroys and removes all per-guild state Maps

**State Management:**
- Music state (queues, players, connections, currentSongs) is held in four module-level `Map<string, ...>` instances in `src/modules/music/commands.ts`, keyed by `guildId`; not persisted to disk
- Rules state is persisted per-guild in `data/rules.json` as `Record<guildId, string[]>`
- Bot/server config is read from `data/config.json` on each request (no in-memory cache)

---

## Key Abstractions

**`SongQueue` interface:**
- Purpose: Bounded FIFO queue (max 20) for music tracks
- Location: `src/modules/music/queue.ts`
- Pattern: Factory function `createQueue()` returns an object implementing `SongQueue` with closure-based private state; interface is exported for typing

**`registerXxxModule(client)` functions:**
- Purpose: Encapsulate all event listener registration for a feature
- Examples: `src/modules/rules/index.ts`, `src/modules/onboarding/index.ts`, `src/modules/music/index.ts`
- Pattern: Takes the shared `Client`, attaches listeners, returns `void`

**`writeJson` / `readJson`:**
- Purpose: All JSON persistence goes through this single abstraction; `writeJson` serializes concurrent writes into a per-filename promise chain
- Location: `src/storage/json-store.ts`
- Pattern: Each filename has its own `Promise<void>` chain stored in `writeQueues: Map<string, Promise<void>>`

---

## Entry Points

**Bot process:**
- Location: `src/index.ts`
- Triggers: `bun run src/index.ts` (or Docker `CMD`)
- Responsibilities: Validate env, register all modules, attach global error/signal handlers, call `client.login()`

**Command deployment script:**
- Location: `src/deploy-commands.ts`
- Triggers: `bun run deploy-commands` (run once manually or in CI after adding new slash commands)
- Responsibilities: Collect `SlashCommandBuilder` instances from each module, PUT them to the Discord guild via REST

---

## Error Handling

**Strategy:** Each module wraps its event listeners in `try/catch` and replies ephemerally to the user. Unhandled rejections are logged at the process level; uncaught exceptions exit the process.

**Patterns:**
- Module listeners catch errors and call `interaction.editReply` (if deferred) or `interaction.reply({ ephemeral: true })` — see `src/modules/rules/index.ts` and `src/modules/music/index.ts`
- `playNext()` in `src/modules/music/commands.ts` swallows stream errors for a single song and recurses to the next track
- `writeJson` swallows queue-chain errors via `.catch(() => undefined)` to prevent one failed write from blocking subsequent writes
- `process.on('unhandledRejection')` logs to stderr; `process.on('uncaughtException')` logs and calls `process.exit(1)`
- `SIGTERM` handler drains the write queue before exiting to prevent data loss on deploy

---

## Cross-Cutting Concerns

**Logging:** `console.log` / `console.error` with bracketed module tags (e.g., `[bot]`, `[rules]`, `[onboarding]`, `[music/play]`)
**Validation:** Zod schemas for env vars (`src/config.ts`) and config file (`src/config.ts`); no runtime validation of Discord payloads beyond discord.js type guards
**Authentication:** Discord-native — `interaction.memberPermissions.has('Administrator')` checked inline in command handlers (`src/modules/rules/commands.ts`); no separate auth layer
**Data directory:** Resolved at runtime from `process.env.DATA_DIR` with fallback to `./data`; allows tests to redirect all I/O to a temp directory
