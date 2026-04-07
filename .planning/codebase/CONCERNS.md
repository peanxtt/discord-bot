# Codebase Concerns

**Analysis Date:** 2026-04-07

This bot is a clean Phase 1 implementation (rules, onboarding, music) with Phase 2a (self-assignable roles) fully specced but not yet built. The codebase is deliberately minimal, so most concerns are structural risks or known gaps rather than accumulated debt. The primary risks are: the Dockerfile references a lockfile that does not exist, unbounded recursion in the music player's error-skip path, all mutable state held in module-level Maps (no restart recovery), and no rate-limiting on any command. Phase 2b/2c modules (leveling, moderation) are entirely unimplemented.

---

## Critical

### Dockerfile references `bun.lockb` which does not exist

- **Files:** `Dockerfile` line 9, `.gitignore` line 5
- **Issue:** The Dockerfile runs `COPY package.json bun.lockb ./` and `bun install --frozen-lockfile --production`. The file `bun.lockb` is not present in the repo — it is explicitly gitignored — and the project has a `pnpm-lock.yaml` instead. The Docker build will fail at the `COPY` step with a "file not found" error.
- **Impact:** The bot cannot be containerised or deployed to Fly.io in its current state.
- **Fix approach:** Either commit a generated `bun.lockb` (run `bun install` locally, remove `bun.lockb` from `.gitignore`, commit the lockfile), or rewrite the Dockerfile to use `pnpm` with `pnpm-lock.yaml` if pnpm is the chosen package manager. The runtime choice (bun vs pnpm) should be made consistently.

### Unbounded recursion in music error-skip path

- **Files:** `src/modules/music/commands.ts` lines 30–44 (`playNext` function)
- **Issue:** When a stream URL fails to resolve, `playNext` calls itself recursively. If every song in a 20-item queue is broken, this produces 20 recursive async frames before hitting the base case. No depth limit or guard is applied.
- **Impact:** A malicious or broken playlist could exhaust the call stack or produce a burst of 20 concurrent yt-dlp subprocess invocations simultaneously.
- **Fix approach:** Add a recursion depth counter parameter, or convert the error-skip loop to an iterative `while` loop with a max-attempts cap.

---

## Medium

### Module-level Maps hold all music state — lost on restart

- **Files:** `src/modules/music/commands.ts` lines 17–20 (`queues`, `players`, `connections`, `currentSongs`)
- **Issue:** All per-guild voice state is stored in in-process Maps. A process crash or SIGTERM drains the write queue for JSON files but the music queue is never persisted.
- **Impact:** Any bot restart (including Fly.io rolling deploy with `strategy = "immediate"`) silently drops active queues. Users receive no notification.
- **Fix approach:** This is an acceptable trade-off for a music bot, but the `strategy = "immediate"` in `fly.toml` (line 16) means zero-downtime deploys are impossible — the voice connection is always killed hard. Acceptable if documented. If persistence is desired, serialize the queue to `data/music-queues.json` the same way rules are persisted.

### `config.json` is required at runtime but has no documented creation step

- **Files:** `src/config.ts` lines 29–36 (`loadConfig`), `.env.example`
- **Issue:** `loadConfig()` throws (crashing whichever handler calls it) if `data/config.json` is missing or malformed. There is no seed/migration script, no `data/config.example.json`, and no mention of this file in `.env.example` or any README.
- **Impact:** A fresh deploy fails silently when the first member joins (`handleMemberJoin` calls `loadConfig()` without a top-level guard in the `ClientReady` sequence).
- **Fix approach:** Add a `data/config.example.json`, document the bootstrap step, or call `loadConfig()` eagerly at startup (in `src/index.ts`) so a missing config causes a clear early exit rather than a silent runtime failure on the first event.

### `readRules` / `readConfig` re-reads the JSON file on every call — no caching

- **Files:** `src/modules/rules/storage.ts` lines 5–8, `src/config.ts` lines 29–36
- **Issue:** Every invocation of `readRules` or `loadConfig` calls `readJson` which calls `readFileSync`. In the `writeRules` function (`storage.ts` line 10) a read is also performed inside the write to merge guild data, meaning a `/rules add` triggers two synchronous file reads.
- **Impact:** For current usage (low traffic, small files) this is negligible. Under heavier load or with large `rules.json` files, repeated synchronous reads block the event loop.
- **Fix approach:** Cache the parsed result in memory and invalidate on write, or use a simple module-level Map as an in-memory store with JSON as a persistence layer.

### `interaction.guildId!` non-null assertions used throughout without guild presence check

- **Files:** `src/modules/music/commands.ts` lines 59, 119, 129, 140, 160; `src/modules/rules/commands.ts` lines 15, 17, 22, 41, 47, 56
- **Issue:** Slash commands can theoretically be invoked in DMs (if the bot has DM command permissions). The `!` assertion will produce `null` being passed to storage functions, writing a `"null"` key into JSON files.
- **Impact:** Low risk given the bot is guild-only and registered only to `GUILD_ID`, but it would silently corrupt storage if ever exposed more broadly.
- **Fix approach:** Add an early guard `if (!interaction.guildId) return` at the top of each handler, which also makes the intent explicit and removes the need for `!`.

### `voiceAdapterCreator` cast via `as unknown as DiscordGatewayAdapterCreator`

- **Files:** `src/modules/music/commands.ts` line 87
- **Issue:** The voice adapter creator is double-cast to bypass a type mismatch between discord.js and `@discordjs/voice`. This is a known incompatibility between the two packages' type definitions at certain version combinations.
- **Impact:** Currently functional. If either package is upgraded, the cast may silently break without a compile-time error.
- **Fix approach:** Pin the two packages to a known-compatible pair and add a comment referencing the discord.js/voice version compatibility matrix. Check if the type mismatch is resolved in newer releases.

### `tests/setup.ts` does not set `CLIENT_ID` env var

- **Files:** `tests/setup.ts` lines 17–18
- **Issue:** `setup.ts` sets `BOT_TOKEN` and `GUILD_ID` but not `CLIENT_ID`, which is required by `loadEnv()`. Any test that imports `src/config.ts` and calls `loadEnv()` directly (rather than being isolated by `vi.resetModules`) could hit the `process.exit(1)` in `loadEnv`.
- **Impact:** Currently avoided because `config.validation.test.ts` only tests `loadConfig()`, not `loadEnv()`. A future test importing the top-level entry point would silently exit the process.
- **Fix approach:** Add `process.env['CLIENT_ID'] = 'test-client-id'` to `tests/setup.ts`.

### `pnpm-lock.yaml` present but runtime uses Bun — package manager mismatch

- **Files:** `package.json`, `pnpm-lock.yaml`, `Dockerfile`
- **Issue:** The project has a `pnpm-lock.yaml` committed (93 KB) but the Dockerfile, `package.json` scripts, and handoff docs all use `bun`. The two lockfiles describe potentially different resolved dependency trees.
- **Impact:** Development environment (pnpm) and production (Bun Docker image) may resolve different dependency versions. The Dockerfile's `--frozen-lockfile` flag refers to `bun.lockb` which doesn't exist (see Critical section above).
- **Fix approach:** Settle on one package manager. If Bun is the choice, delete `pnpm-lock.yaml`, generate `bun.lockb`, and remove `bun.lockb` from `.gitignore`.

---

## Low

### Recursive `playNext` silently swallows all stream errors

- **Files:** `src/modules/music/commands.ts` lines 37–44
- **Issue:** When a song fails to stream, it is skipped with `// Skip broken stream, try next` and no message is sent to the Discord channel. Users have no visibility into which songs were skipped or why.
- **Impact:** Poor UX — the queue may drain silently if most songs are unavailable.
- **Fix approach:** Emit a Discord message (e.g. via a channel follow-up) when a song is skipped due to an error, if a text channel is available. At minimum, log the skipped song title.

### `unhandledRejection` is logged but does not exit

- **Files:** `src/index.ts` lines 24–26
- **Issue:** `uncaughtException` exits with code 1, but `unhandledRejection` only logs and continues. Depending on what the rejected promise was doing, the bot may be in an inconsistent state after the rejection.
- **Impact:** Low in practice because most async paths have try/catch. A missed rejection from a future module could leave the bot running in a degraded state without an operator restart.
- **Fix approach:** Consider whether unhandled rejections should also trigger `process.exit(1)`. At minimum, they should be counted/monitored.

### No rate limiting on any slash command

- **Files:** All command handlers in `src/modules/*/commands.ts`
- **Issue:** No cooldown or per-user rate limiting is applied to any command. `/play` in particular spawns a `yt-dlp` subprocess on every invocation.
- **Impact:** A user running `/play` in a tight loop could fork many concurrent yt-dlp processes and exhaust CPU/memory on the Fly.io instance.
- **Fix approach:** Add a simple in-memory per-user cooldown Map for resource-intensive commands (minimum: `/play`). Discord's own rate limits provide some protection but do not prevent rapid repeated single-user calls.

### Phase 2 modules (2b: leveling, 2c: moderation) are entirely unimplemented

- **Files:** `src/index.ts` (no import of leveling or moderation modules), `docs/handoff-2026-03-26.md` Phase 2 roadmap
- **Issue:** The handoff doc records design decisions for Phase 2b (XP/leveling) and 2c (warnings/moderation) but no code exists. `GuildMessages` and `MessageContent` intents are already requested in `src/client.ts` lines 8–9 but unused.
- **Impact:** Privileged intents (`MessageContent`) are requested unnecessarily, which requires Discord approval for verified bots and increases the bot's attack surface.
- **Fix approach:** Remove `GuildMessages` and `MessageContent` intents until Phase 2b is implemented. Re-add them when the leveling module is built.

### Phase 2a (roles module) spec is complete but not yet wired

- **Files:** `src/index.ts`, `src/deploy-commands.ts`, `docs/superpowers/specs/2026-03-26-phase2a-roles-design.md`
- **Issue:** The wiring checklist in `docs/handoff-2026-03-26.md` lists three explicit TODOs: importing and registering `registerRolesModule`, adding `rolesCommand.toJSON()` to deploy-commands, and running `bun run deploy-commands` post-deploy. None of these are done.
- **Impact:** The roles feature is not active; no test coverage gap (the module doesn't exist yet), but it is the most immediate pending work.
- **Fix approach:** Implement Phase 2a following the spec in `docs/superpowers/specs/2026-03-26-phase2a-roles-design.md` and the wiring checklist in `docs/handoff-2026-03-26.md`.

### `mockMessage.ts` helper is unused in any current test

- **Files:** `tests/helpers/mockMessage.ts`
- **Issue:** `createMockMessage` is defined but never imported in any test file. It was likely scaffolded for Phase 2b (message-based leveling/XP) which is not yet built.
- **Impact:** Dead code; no functional concern, but adds confusion.
- **Fix approach:** Leave in place for Phase 2b, or add a comment explaining it is pre-scaffolded for the leveling module.

### No health-check or readiness probe in `fly.toml`

- **Files:** `fly.toml`
- **Issue:** The Fly.io configuration has no `[checks]` block. Fly.io cannot distinguish between a running-but-broken bot and a healthy one after deploy.
- **Impact:** A broken deploy (e.g. missing env vars causing startup exit) may not be caught automatically by the platform.
- **Fix approach:** Add a TCP or HTTP health check, or rely on process exit codes (Bun will exit non-zero if `process.exit(1)` is called, which Fly.io can detect and roll back).

### `data/` directory only has `.gitkeep` — no config bootstrap documentation

- **Files:** `data/.gitkeep`, `src/config.ts`
- **Issue:** The `data/` directory is the persistent volume mount point. `config.json` must exist there before the bot can handle member join events, but there is no seed file, migration script, or documentation in the repo explaining how to create it.
- **Impact:** A new operator deploying the bot has no obvious path to creating a valid `config.json`.
- **Fix approach:** Add a `data/config.example.json` (gitignored from `data/*.json` — would need a specific exclude) or document the setup in the project README.

---

## Test Coverage Gaps

### Admin channel bootstrap in Phase 2a is explicitly untested

- **What's not tested:** The `ClientReady` handler that creates the `#bot-admin` channel in `src/modules/roles/index.ts` (not yet written, but noted in the spec as "verified manually on deploy")
- **Files:** `docs/superpowers/specs/2026-03-26-phase2a-roles-design.md` (section: Testing Strategy)
- **Risk:** Idempotency and permission-error handling paths (missing `ManageChannels`) will only be validated in production.
- **Priority:** Low — the spec explicitly deems this acceptable.

### `src/index.ts` and `src/deploy-commands.ts` are excluded from coverage

- **What's not tested:** Entry point wiring, module registration order, SIGTERM drain sequence
- **Files:** `vitest.config.ts` lines 9–10 (`exclude` list)
- **Risk:** A wiring regression (e.g. a module not being registered) would only be caught at runtime.
- **Priority:** Low — entry-point integration tests are typically replaced by manual smoke testing.

### No test for `loadConfig()` being called at runtime (vs test environment)

- **What's not tested:** Behaviour when `config.json` is absent at the moment a `guildMemberAdd` event fires (as opposed to tests which always write `config.json` in `beforeEach`)
- **Files:** `src/modules/onboarding/welcome.ts` line 12, `tests/integration/onboarding.test.ts`
- **Risk:** A misconfigured production deploy would throw an uncaught error inside the `guildMemberAdd` handler. The error is caught by the module's `.catch` wrapper and logged, but the failure mode is silent to the operator.
- **Priority:** Medium — worth adding a test case for a missing `config.json` to verify the error is logged gracefully.

---

*Concerns audit: 2026-04-07*
