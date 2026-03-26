# Discord Bot Design Spec

**Date:** 2026-03-26
**Project:** Private Discord Server Bot
**Stack:** TypeScript (strict), Bun runtime, discord.js v14

---

## Overview

A feature-rich Discord bot for a private server. Handles member onboarding, server rules management, music playback, and a suite of community/fun features. Deployed on Fly.io free tier.

---

## Architecture

### Approach: Feature-Based Modules

Each feature is a self-contained module under `src/modules/`. A central loader in `src/index.ts` registers all modules at startup. Commands are slash commands registered with Discord's API.

### Project Structure

```
src/
├── index.ts                  # Entry point — bot login, module loader
├── deploy-commands.ts        # One-time script: registers slash commands with Discord API
├── client.ts                 # discord.js Client singleton
├── config.ts                 # Env vars (token, guild ID, role IDs)
│
├── modules/
│   ├── onboarding/
│   │   ├── index.ts          # Registers guildMemberAdd event
│   │   └── welcome.ts        # Welcome embed + verify button logic
│   │
│   ├── rules/
│   │   ├── index.ts          # Registers /rules commands
│   │   ├── commands.ts       # /rules add, list, remove, clear
│   │   └── storage.ts        # Read/write rules.json
│   │
│   ├── music/
│   │   ├── index.ts          # Registers music commands
│   │   ├── commands.ts       # Slash command handlers
│   │   ├── player.ts         # YouTube audio player
│   │   └── queue.ts          # Per-guild song queue
│   │
│   ├── roles/
│   │   ├── index.ts          # Self-assignable role menu
│   │   └── commands.ts       # /roles command
│   │
│   ├── leveling/
│   │   ├── index.ts          # XP tracking on messageCreate
│   │   ├── xp.ts             # XP calculation, level-up logic
│   │   └── storage.ts        # Read/write xp.json
│   │
│   ├── moderation/
│   │   ├── index.ts          # Registers mod commands
│   │   └── commands.ts       # /warn, /kick, /ban, /timeout
│   │
│   ├── polls/
│   │   └── commands.ts       # /poll command
│   │
│   ├── reminders/
│   │   ├── commands.ts       # /remind command
│   │   └── scheduler.ts      # In-memory reminder scheduler
│   │
│   ├── birthdays/
│   │   ├── commands.ts       # /birthday set
│   │   └── scheduler.ts      # Daily check, post shoutout
│   │
│   ├── trivia/
│   │   └── commands.ts       # /trivia — Open Trivia DB
│   │
│   ├── minigames/
│   │   └── commands.ts       # /coinflip, /dice, /8ball
│   │
│   └── counting/
│       └── index.ts          # Monitors counting channel
│
└── data/
    ├── rules.json            # Server rules
    ├── config.json           # Channel IDs, role IDs
    ├── xp.json               # Member XP records
    ├── birthdays.json        # Member birthdays
    ├── reminders.json        # Pending reminders
    └── warnings.json         # Per-user warning history

tests/
├── setup.ts                  # Global mocks, test env vars
├── vitest.config.ts
├── helpers/
│   ├── mockInteraction.ts    # createMockInteraction factory
│   ├── mockMember.ts
│   ├── mockMessage.ts
│   └── testStorage.ts        # Redirects data/ to temp dir during tests
├── unit/
│   ├── xp.formula.test.ts
│   ├── xp.cooldown.test.ts
│   ├── queue.test.ts
│   ├── reminder.parse.test.ts
│   ├── reminder.due.test.ts
│   ├── counting.test.ts
│   └── config.validation.test.ts
└── integration/
    ├── rules.test.ts
    ├── music.test.ts
    ├── onboarding.test.ts
    ├── leveling.test.ts
    ├── moderation.test.ts
    ├── polls.test.ts
    ├── reminders.test.ts
    └── counting.test.ts
```

### Data Flow

```
Discord API
    │
    ▼
discord.js Client (src/client.ts)
    │
    ├─ guildMemberAdd ──────────► Onboarding Module
    ├─ messageCreate ───────────► Leveling Module, Counting Module
    ├─ interactionCreate ───────► Command Router (src/index.ts)
    │   ├─ /rules *             ► Rules Module
    │   ├─ /play|skip|stop|...  ► Music Module
    │   ├─ /roles               ► Roles Module
    │   ├─ /warn|kick|ban|...   ► Moderation Module
    │   ├─ /poll                ► Polls Module
    │   ├─ /remind              ► Reminders Module
    │   ├─ /birthday            ► Birthdays Module
    │   ├─ /trivia              ► Trivia Module
    │   ├─ /coinflip|dice|8ball ► Mini-games Module
    │   └─ [verify button]      ► Onboarding Module
    └─ voiceStateUpdate ───────► Music Module (cleanup on leave)
```

---

## Feature Modules

### Phase 1 — Core

#### Onboarding
- Triggers on `guildMemberAdd`
- Posts welcome embed in configured `#welcome` channel
- Embed includes a "I've read the rules" button
- On button click: assigns the configured "Member" role, disables button
- Config: `WELCOME_CHANNEL_ID`, `VERIFIED_ROLE_ID` in `data/config.json`

#### Rules
| Command | Permission | Description |
|---|---|---|
| `/rules list` | Everyone | Display all rules as numbered embed |
| `/rules add [text]` | Admin | Append a new rule |
| `/rules remove [number]` | Admin | Remove rule by index |
| `/rules clear` | Admin | Wipe all rules (requires confirmation) |

- Rules persisted to `data/rules.json`
- Admin check: `interaction.memberPermissions.has('Administrator')`

#### Music
| Command | Description |
|---|---|
| `/play [query or URL]` | Search YouTube, join voice channel, play or enqueue |
| `/skip` | Skip current track, play next |
| `/stop` | Stop playback, clear queue, leave voice channel |
| `/queue` | Show current queue |
| `/nowplaying` | Show current track with progress indicator |

- Audio source: YouTube via `yt-dlp-wrap` (see Key Libraries)
- Voice: `@discordjs/voice`
- Queue: in-memory per guild (`Map<guildId, Song[]>`)
- Max queue size: 20 songs (to cap memory usage on free tier)
- Auto-leaves voice channel when queue empties
- `/play` must call `deferReply()` immediately — yt-dlp resolution can exceed the 3s Discord interaction window

---

### Phase 2 — Community

#### Self-Assignable Roles
- `/roles` — displays a button/select menu of available roles
- Members can pick and toggle roles (e.g. interests, game tags)
- Available roles configured via `data/config.json`

#### Leveling / XP
- Earns XP on every message (configurable cooldown to prevent spam farming)
- XP per message: 15–25 (randomised), with a 60s cooldown per user to prevent spam farming
- Level threshold formula: `xpRequired(level) = 5 * level^2 + 50 * level + 100` (same as MEE6)
- Level-up triggers a channel announcement and optional role reward
- `/rank` — shows a member's current level and XP
- Persisted to `data/xp.json`

#### Moderation
| Command | Permission | Description |
|---|---|---|
| `/warn [user] [reason]` | `KickMembers` permission | Log a warning, DM the user |
| `/kick [user] [reason]` | `KickMembers` permission | Kick member from server |
| `/ban [user] [reason]` | `BanMembers` permission | Ban member |
| `/timeout [user] [duration]` | `ModerateMembers` permission | Timeout (mute) a member |

- Permission checks use `interaction.memberPermissions.has('KickMembers')` etc. (Discord permission bits, not a role name)
- All mod actions logged to a configured `#mod-log` channel (ID stored in `data/config.json` as `MOD_LOG_CHANNEL_ID`)
- Warnings persisted to `data/warnings.json` per user (so warn history survives restarts)
- `/warnings [user]` — mod-only command to view a user's warning history

---

### Phase 3 — Fun & Utilities

#### Polls
- `/poll [question] [option1] [option2] ...` — creates an embed with **button-based** voting (not reactions)
- Max 5 options
- Each option is a `ButtonBuilder` component; tally shown in embed footer
- No extra privileged intents required

#### Reminders
- `/remind me in [duration] [message]` — bot DMs the user after the duration
- Stored in `data/reminders.json`
- On process startup, all pending reminders are loaded from disk and re-scheduled in memory
- Checked on a `setInterval` tick (every 30s)

#### Birthday Tracker
- `/birthday set [date]` — member registers their birthday (MM-DD)
- Bot checks daily and posts a birthday shoutout in a configured channel
- Stored in `data/birthdays.json`

#### Trivia
- `/trivia` — fetches a random question from Open Trivia DB (free, no auth)
- Multiple choice, 15s answer window via buttons

#### Mini-games
- `/coinflip` — heads or tails
- `/dice [sides]` — roll a die (default d6)
- `/8ball [question]` — magic 8-ball response

#### Counting Game
- Monitors a dedicated `#counting` channel
- Resets count and posts a message if the streak is broken (wrong number or same user twice)
- Current count held in-memory (synchronous update — prevents race conditions between near-simultaneous messages)
- Bot ignores its own messages (`if (message.author.bot) return`)

---

## Key Libraries

| Purpose | Library / Tool |
|---|---|
| Runtime | **Bun** (runs TypeScript natively — no build step) |
| Discord API | `discord.js v14` |
| Voice audio | `@discordjs/voice` |
| YouTube audio | `yt-dlp-wrap` (shells out to `yt-dlp` binary for stream URL) |
| Audio encoding | `@discordjs/opus` (N-API addon — Bun-compatible); fallback: `opusscript` |
| Config/env | `dotenv` (or Bun's native `Bun.env`) |
| Atomic file writes | `write-file-atomic` |
| Runtime validation | `zod` |
| Testing | `vitest` (runs under Bun) |

### Why Bun

- **TypeScript runs natively** — no `tsc` compile step, no `tsx`, no `ts-node`. `bun run src/index.ts` just works.
- **Faster installs** — `bun install` is ~10× faster than `npm install`, relevant on Fly.io deploy.
- **Smaller Dockerfile** — no `dist/` folder, no compile step, source `.ts` files run directly.
- **N-API compatible** — `@discordjs/opus` is a Node-API native addon; Bun supports N-API natively. If a build issue occurs, swap to `opusscript` (pure JS, slightly slower).
- **Built-in test runner** — `bun test` is an option, but we use `vitest` for its richer assertion API and coverage tooling.

### Music Audio Pipeline

`yt-dlp-wrap` is the single audio source. Flow:
1. `/play [query]` → `yt-dlp --get-url` to resolve a direct stream URL
2. Stream URL passed to `createAudioResource()` from `@discordjs/voice`
3. Resource played via `AudioPlayer`

Do not use `ytdl-core` or its forks — they break frequently with YouTube changes. `yt-dlp` is updated regularly and is the reliable choice.

---

## Known Drawbacks & Edge Cases

These are real risks in the chosen stack and deployment model. Each has a documented mitigation.

### Fly.io Free Tier

| Risk | Impact | Mitigation |
|---|---|---|
| Rolling deploy + single volume | New VM can't mount volume while old VM holds it → deploy hangs | Add `[deploy] strategy = "immediate"` to `fly.toml` (kills old VM first) |
| 256MB memory limit | FFmpeg (~50MB) + yt-dlp + Node.js can spike to ~220MB; OOM kills process | Cap queue at 20 songs; Fly.io auto-restarts on OOM |
| No graceful shutdown | `fly deploy` sends SIGTERM; partial writes can corrupt JSON | Handle `SIGTERM`: flush pending writes, disconnect voice, then exit |

### JSON File Storage

| Risk | Impact | Mitigation |
|---|---|---|
| Concurrent XP writes | 5 users message simultaneously → 5 parallel reads of same state → only last write survives | All writes go through an async write-queue (single writer per file); use `write-file-atomic` |
| Crash mid-write | `writeFile` is non-atomic; partial write = invalid JSON → crash loop on next startup | `write-file-atomic` writes to a temp file then renames (POSIX-atomic) |
| Missing/malformed JSON on startup | Undefined key access cascades to unhandled errors | Validate all JSON files against Zod schemas at startup; exit with clear error if invalid |

### Discord Gateway & Intents

| Risk | Impact | Mitigation |
|---|---|---|
| `GuildMembers` privileged intent not enabled | `guildMemberAdd` never fires → onboarding silently broken | Document in README; validate intent is present at startup |
| `MessageContent` privileged intent not enabled | `message.content` is empty string → leveling and counting broken | Same as above; both intents must be enabled in Discord Developer Portal |
| 3-second interaction timeout | `/play` resolves yt-dlp URL before replying → can exceed 3s → interaction fails | Call `interaction.deferReply()` immediately; edit reply after resolution |
| Interaction token expires (15 min) | Long-running operations after `deferReply()` can fail | Keep all operations under 15 minutes; no risk in practice for this bot |

### Music Module

| Risk | Impact | Mitigation |
|---|---|---|
| yt-dlp subprocess hangs | Queue blocks indefinitely | Set 30s timeout on yt-dlp subprocess; kill and reply with error if exceeded |
| Bot kicked from voice channel | `VoiceConnection` disconnects; queue persists orphaned | Subscribe to `VoiceConnectionStatus.Disconnected`; destroy connection and clear guild queue |
| Geo-blocked / age-restricted video | yt-dlp returns error or empty URL | Catch yt-dlp error; reply "This video is unavailable. Try another track." |
| Two concurrent `/play` commands | Race on `joinVoiceChannel` | Per-guild mutex lock during voice join + playback start |

### Onboarding

| Risk | Impact | Mitigation |
|---|---|---|
| Member leaves and rejoins | Second welcome message sent; second verify button appears | Check if member already has verified role before sending welcome message |
| Verify button on old message (post-restart) | Button still fires; bot processes it correctly — no issue | Config is read at interaction time, not cached at startup — safe |

### Leveling / XP

| Risk | Impact | Mitigation |
|---|---|---|
| XP cooldown lost on restart | Users can farm XP during the cooldown window after a restart | Acceptable trade-off; documented; no security impact on a private server |
| Level-up channel not configured | `channels.cache.get(undefined)` throws | Validate `LEVEL_UP_CHANNEL_ID` exists in `config.json` at startup |

### Reminders

| Risk | Impact | Mitigation |
|---|---|---|
| Overdue reminders fire all at once on restart | Spam if bot was down for hours | On startup: if reminder is overdue by >5 minutes, prefix DM with "This reminder was delayed:" |

### Trivia & Polls

| Risk | Impact | Mitigation |
|---|---|---|
| Two users answer trivia simultaneously | Both marked correct | On first correct answer, immediately disable all buttons via `message.edit()` |
| Poll button after bot restart | Old poll buttons fire; bot has lost in-memory tally | Store poll tally in the embed footer itself (Discord message is the source of truth); parse it on each button click |

### Moderation

| Risk | Impact | Mitigation |
|---|---|---|
| Warning history lost on restart | No persistent record of mod actions | Warnings persisted to `data/warnings.json` (covered above) |

---

## Error Handling

### Per-Command Pattern

Every command handler follows this structure:
```ts
async execute(interaction: ChatInputCommandInteraction) {
  // For commands that do async work > 3s
  await interaction.deferReply();

  try {
    // ... command logic
    await interaction.editReply({ content: 'Done.' });
  } catch (error) {
    console.error(`[${interaction.commandName}]`, error);
    const msg = 'Something went wrong. Please try again.';
    if (interaction.deferred) {
      await interaction.editReply({ content: msg });
    } else if (!interaction.replied) {
      await interaction.reply({ content: msg, ephemeral: true });
    }
  }
}
```

### Specific Errors

| Scenario | Handling |
|---|---|
| YouTube search / yt-dlp fails | Reply: "Couldn't find that track. Try a different search." |
| yt-dlp subprocess timeout (>30s) | Kill process; reply: "Search timed out. Try again." |
| User not in voice channel | Reply: "Join a voice channel first." (ephemeral) |
| Missing permissions | Reply: "You don't have permission to use this command." (ephemeral) |
| Geo-blocked / unavailable video | Reply: "This video is unavailable. Try another track." |
| JSON schema validation failure at startup | `console.error` + `process.exit(1)` with clear message |
| Unhandled promise rejection | Log to console; process stays alive |
| Uncaught exception | Log to console; `process.exit(1)` so Fly.io restarts a clean process |

### Global Handlers
```ts
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
process.on('uncaughtException', (err) => { console.error('Uncaught exception:', err); process.exit(1); });
process.on('SIGTERM', async () => {
  // Flush pending writes, disconnect all voice connections, then exit
  await gracefulShutdown();
  process.exit(0);
});
```

---

## Deployment — Fly.io

### fly.toml
```toml
app = "my-discord-bot"
primary_region = "sin"

[build]
  dockerfile = "Dockerfile"

[env]
  NODE_ENV = "production"

[mounts]
  source = "bot_data"
  destination = "/app/data"

[deploy]
  strategy = "immediate"
```

> `strategy = "immediate"` is required because Fly.io volumes can only be attached to one VM at a time. Rolling deploys (default) would spin up a new VM before stopping the old one — both would compete for the same volume and the deploy would hang. `immediate` stops the old VM first, then starts the new one (brief downtime acceptable for a private bot).

A Fly.io Volume named `bot_data` must be created before first deploy:
```bash
fly volumes create bot_data --region sin --size 1
```

This mounts `/app/data` as persistent storage so `rules.json`, `xp.json`, `birthdays.json`, and `reminders.json` survive restarts and redeploys.

### Dockerfile
```dockerfile
FROM oven/bun:1-alpine
# yt-dlp and ffmpeg via apk
RUN apk add --no-cache yt-dlp ffmpeg python3
WORKDIR /app
COPY package.json bun.lockb ./
RUN bun install --frozen-lockfile --production
COPY src/ ./src/
COPY tsconfig.json ./
# Bun runs TypeScript directly — no compile step needed
CMD ["bun", "run", "src/index.ts"]
```

No `dist/` directory, no `tsc` build, no `tsx` wrapper. Source TypeScript runs as-is.

### Command Registration

Slash commands must be registered with Discord's API once before they appear. Run this after any command changes:

```bash
bun run src/deploy-commands.ts
```

This calls Discord's REST API to register all slash commands guild-scoped (instant) during development, and globally (up to 1h propagation) for production.

### Configuration: Env vars vs config.json

| Key | Where | Reason |
|---|---|---|
| `BOT_TOKEN` | Env / Fly.io secret | Sensitive credential |
| `GUILD_ID` | Env / Fly.io secret | Deployment-specific |
| `WELCOME_CHANNEL_ID` | `data/config.json` | Changeable at runtime by admins |
| `VERIFIED_ROLE_ID` | `data/config.json` | Changeable at runtime by admins |
| `MOD_LOG_CHANNEL_ID` | `data/config.json` | Changeable at runtime by admins |

Rule: secrets and deploy-time values → env vars. Server-specific IDs that admins may change → `config.json` on the persistent volume.

### Secrets (set via CLI)
```bash
fly secrets set BOT_TOKEN=xxx
fly secrets set GUILD_ID=xxx
```

Channel IDs and role IDs (`WELCOME_CHANNEL_ID`, `VERIFIED_ROLE_ID`, `MOD_LOG_CHANNEL_ID`) are stored in `data/config.json` on the persistent volume — not as secrets.

### Local Development
```bash
bun install                    # install deps
bun run src/index.ts           # run bot (TypeScript natively, no compile step)
bun run src/deploy-commands.ts # register slash commands
```

### Deploy
```bash
fly launch     # first time
fly deploy     # subsequent deploys
```

Fly.io free tier provides 3 shared VMs — sufficient for a single persistent bot process.

---

## TypeScript Enforcement

TypeScript is not optional — it is the language. No `.js` files exist in `src/`. All configuration, all tests, all scripts are `.ts`.

### tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": true,
    "skipLibCheck": false,
    "types": ["bun-types"]
  },
  "include": ["src/**/*", "tests/**/*"],
  "exclude": ["node_modules"]
}
```

Key flags:
- `strict` — enables `strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `noImplicitAny`, etc.
- `noUncheckedIndexedAccess` — `arr[0]` returns `T | undefined`, not `T` (catches silent runtime crashes)
- `noImplicitReturns` — every code path in a function must return explicitly
- `exactOptionalPropertyTypes` — `{ foo?: string }` means `foo` is `string | undefined`, not also `null`

### ESLint

```jsonc
// .eslintrc.json
{
  "extends": [
    "plugin:@typescript-eslint/recommended",
    "plugin:@typescript-eslint/recommended-requiring-type-checking"
  ],
  "rules": {
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-floating-promises": "error",
    "@typescript-eslint/switch-exhaustiveness-check": "error",
    "@typescript-eslint/consistent-type-imports": "error",
    "no-console": "off"
  }
}
```

`no-floating-promises` is the most important rule for a Discord bot — every `interaction.reply()`, `channel.send()`, and `member.roles.add()` returns a Promise. Forgetting `await` on them causes silent failures that are hard to debug.

### Type-check script

```json
// package.json scripts
{
  "typecheck": "tsc --noEmit",
  "lint": "eslint src tests --ext .ts",
  "test": "vitest run",
  "test:watch": "vitest",
  "test:coverage": "vitest run --coverage"
}
```

`bun run typecheck` must pass before every commit. Bun runs TypeScript natively at runtime but does not type-check — `tsc --noEmit` is the type-checking step.

### No `any` policy

`any` is banned. When interacting with external data (JSON files, Discord API payloads, yt-dlp output), use Zod to parse and infer types:

```ts
// ✅ Correct — Zod parses and types the data
const config = configSchema.parse(JSON.parse(raw))
// config is fully typed; no any

// ❌ Banned
const config = JSON.parse(raw) as any
```

---

## Testing Strategy — TDD + Testing Trophy (Reference-Grade)

### Philosophy

Tests are written **before** the code they cover (TDD). Every test must do exactly one of three things:

| Test type | Question it answers |
|---|---|
| **Contract** | "What does this module promise to always do?" |
| **Boundary** | "What happens at the exact edge of valid/invalid input?" |
| **Behaviour** | "What observable outcome does the user experience?" |

A test that does none of these is deleted, not modified to pass. Coverage is a floor (80%), not a goal. A test written only to raise a percentage number is a liability — it gives false confidence and obscures real failures.

**The anti-patterns to eliminate:**
```ts
// ❌ Tests implementation detail — fragile, meaningless
expect(writeFile).toHaveBeenCalledWith('data/rules.json', ...)

// ❌ Trivially true — tests nothing
expect(result).toBeDefined()

// ❌ Written to pass, not to fail on regression
expect(true).toBe(true)

// ✅ Tests the contract: "rules added via add are visible in list"
await handleRulesAdd(interaction({ text: 'No spam' }))
const reply = await captureReply(handleRulesList)
expect(reply.embed.description).toContain('No spam')
```

**Kent C. Dodds' Testing Trophy** applied to this bot:

```
          ▲
         /E2E\           ← few: full bot against real test server (manual)
        /──────\
       /        \
      / Integrat \       ← most tests: command handlers + storage + Discord mock
     /  ion tests \      ← real app logic, fake Discord objects
    /──────────────\
   /   Unit tests   \    ← pure functions only: formulas, parsers, queue ops
  /──────────────────\
    Static Analysis      ← TypeScript strict + ESLint (free, always-on)
```

---

### TDD Workflow

For every feature, in this order:
1. Define the **contract** in a comment: what must always be true?
2. Write a test that fails because the code doesn't exist yet
3. Write minimum code to make it pass — no extras
4. Refactor with tests green
5. Add **boundary** tests for every edge case in the contract
6. Add **behaviour** tests for each user-visible outcome

---

### Layer 1 — Static Analysis

```json
// tsconfig.json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true
  }
}
```

ESLint rules that catch real bugs for free: `@typescript-eslint/no-floating-promises`, `@typescript-eslint/no-explicit-any`, `@typescript-eslint/switch-exhaustiveness-check`.

---

### Layer 2 — Unit Tests

Framework: **Vitest**. Only test pure functions (no I/O, no Discord, no side effects).

Each test file lists its **contract** at the top as a comment block, then covers all boundaries.

---

#### `tests/unit/xp.formula.test.ts`

**Contract**: `xpRequired(level)` returns the minimum cumulative XP to reach `level`.
Formula: `5 * level² + 50 * level + 100`.

```ts
describe('xpRequired — contract', () => {
  it('level 0 requires 0 XP (base state)', () => expect(xpRequired(0)).toBe(0))
  it('level 1 requires 155 XP', () => expect(xpRequired(1)).toBe(155))
  it('level 2 requires 330 XP', () => expect(xpRequired(2)).toBe(330))
})

describe('xpRequired — boundaries', () => {
  it('never returns a negative value', () => {
    expect(xpRequired(0)).toBeGreaterThanOrEqual(0)
  })
  it('always increases with each level (monotonic)', () => {
    for (let l = 0; l < 50; l++) {
      expect(xpRequired(l + 1)).toBeGreaterThan(xpRequired(l))
    }
  })
  it('handles large levels without overflow (level 100)', () => {
    expect(() => xpRequired(100)).not.toThrow()
    expect(Number.isFinite(xpRequired(100))).toBe(true)
  })
})
```

---

#### `tests/unit/xp.cooldown.test.ts`

**Contract**: `shouldGrantXP(lastMessageAt, now)` returns `true` only when ≥60s have elapsed.

```ts
describe('shouldGrantXP — contract', () => {
  it('grants XP when no prior message (null lastMessageAt)', () =>
    expect(shouldGrantXP(null, Date.now())).toBe(true))
  it('grants XP after exactly 60s', () =>
    expect(shouldGrantXP(Date.now() - 60_000, Date.now())).toBe(true))
  it('denies XP before 60s have elapsed', () =>
    expect(shouldGrantXP(Date.now() - 59_999, Date.now())).toBe(false))
})

describe('shouldGrantXP — boundaries', () => {
  it('grants at exactly 60000ms (not 59999ms)', () => {
    const base = 1_000_000
    expect(shouldGrantXP(base, base + 59_999)).toBe(false)
    expect(shouldGrantXP(base, base + 60_000)).toBe(true)
  })
  it('grants when now === lastMessageAt + 60000 (boundary is inclusive)', () => {
    const last = 5000
    expect(shouldGrantXP(last, last + 60_000)).toBe(true)
  })
})
```

---

#### `tests/unit/queue.test.ts`

**Contract**: The guild song queue is a bounded FIFO. Max 20 songs. `enqueue` on a full queue is rejected without modifying the queue.

```ts
describe('Queue — contract', () => {
  it('starts empty', () => expect(createQueue().isEmpty()).toBe(true))
  it('enqueue then dequeue returns the same song', () => {
    const q = createQueue()
    const song = { title: 'Never Gonna Give You Up', url: 'https://...' }
    q.enqueue(song)
    expect(q.dequeue()).toEqual(song)
  })
  it('maintains FIFO order', () => {
    const q = createQueue()
    q.enqueue({ title: 'A', url: '' })
    q.enqueue({ title: 'B', url: '' })
    expect(q.dequeue()?.title).toBe('A')
    expect(q.dequeue()?.title).toBe('B')
  })
})

describe('Queue — boundaries', () => {
  it('accepts exactly 20 songs (max capacity)', () => {
    const q = createQueue()
    for (let i = 0; i < 20; i++) q.enqueue({ title: `Song ${i}`, url: '' })
    expect(q.size()).toBe(20)
  })
  it('rejects the 21st song and returns false', () => {
    const q = createQueue()
    for (let i = 0; i < 20; i++) q.enqueue({ title: `Song ${i}`, url: '' })
    expect(q.enqueue({ title: 'Overflow', url: '' })).toBe(false)
    expect(q.size()).toBe(20) // unchanged
  })
  it('dequeue on empty queue returns null (not throws)', () => {
    expect(createQueue().dequeue()).toBeNull()
  })
  it('peek does not remove the song', () => {
    const q = createQueue()
    q.enqueue({ title: 'A', url: '' })
    q.peek()
    expect(q.size()).toBe(1)
  })
})
```

---

#### `tests/unit/reminder.parse.test.ts`

**Contract**: `parseTimeString(input)` converts human duration strings to milliseconds. Returns `null` for unparseable input.

```ts
describe('parseTimeString — contract', () => {
  it('"30m" → 1800000ms', () => expect(parseTimeString('30m')).toBe(1_800_000))
  it('"1h" → 3600000ms', () => expect(parseTimeString('1h')).toBe(3_600_000))
  it('"90s" → 90000ms', () => expect(parseTimeString('90s')).toBe(90_000))
  it('"1h30m" → 5400000ms', () => expect(parseTimeString('1h30m')).toBe(5_400_000))
})

describe('parseTimeString — boundaries', () => {
  it('"0m" → null (zero duration is invalid)', () => expect(parseTimeString('0m')).toBeNull())
  it('"0s" → null', () => expect(parseTimeString('0s')).toBeNull())
  it('empty string → null', () => expect(parseTimeString('')).toBeNull())
  it('garbage input → null (does not throw)', () => expect(parseTimeString('banana')).toBeNull())
  it('negative value → null', () => expect(parseTimeString('-5m')).toBeNull())
  it('"1d" → 86400000ms (days supported)', () => expect(parseTimeString('1d')).toBe(86_400_000))
})
```

---

#### `tests/unit/reminder.due.test.ts`

**Contract**: `isDue(reminder, now)` is true when `now >= reminder.fireAt`. `isOverdue(reminder, now)` is true when `now > reminder.fireAt + 300_000` (5min grace).

```ts
describe('isDue — boundaries', () => {
  it('not due 1ms before fireAt', () =>
    expect(isDue({ fireAt: 1000 }, 999)).toBe(false))
  it('due at exactly fireAt', () =>
    expect(isDue({ fireAt: 1000 }, 1000)).toBe(true))
  it('due after fireAt', () =>
    expect(isDue({ fireAt: 1000 }, 2000)).toBe(true))
})

describe('isOverdue — boundaries', () => {
  it('not overdue at fireAt + 5min exactly', () =>
    expect(isOverdue({ fireAt: 0 }, 300_000)).toBe(false))
  it('overdue at fireAt + 5min + 1ms', () =>
    expect(isOverdue({ fireAt: 0 }, 300_001)).toBe(true))
})
```

---

#### `tests/unit/counting.test.ts`

**Contract**: `isValidNext(state, userId, input)` returns `valid` only when input equals `state.count + 1` AND `userId !== state.lastUserId`.

```ts
describe('isValidNext — contract', () => {
  it('accepts the correct next number from a different user', () =>
    expect(isValidNext({ count: 5, lastUserId: 'a' }, 'b', '6')).toBe(true))
  it('rejects wrong number', () =>
    expect(isValidNext({ count: 5, lastUserId: 'a' }, 'b', '7')).toBe(false))
  it('rejects same user as last', () =>
    expect(isValidNext({ count: 5, lastUserId: 'a' }, 'a', '6')).toBe(false))
})

describe('isValidNext — boundaries', () => {
  it('accepts count advancing from 0 to 1', () =>
    expect(isValidNext({ count: 0, lastUserId: null }, 'a', '1')).toBe(true))
  it('rejects non-numeric input', () =>
    expect(isValidNext({ count: 5, lastUserId: 'a' }, 'b', 'six')).toBe(false))
  it('rejects decimal input (5.0 is not 6)', () =>
    expect(isValidNext({ count: 5, lastUserId: 'a' }, 'b', '5.0')).toBe(false))
  it('rejects empty string', () =>
    expect(isValidNext({ count: 5, lastUserId: 'a' }, 'b', '')).toBe(false))
})
```

---

#### `tests/unit/config.validation.test.ts`

**Contract**: Config schema rejects incomplete or malformed configs at startup.

```ts
describe('config schema — contract', () => {
  it('accepts a valid config', () => {
    expect(() => parseConfig({ WELCOME_CHANNEL_ID: '123', VERIFIED_ROLE_ID: '456', MOD_LOG_CHANNEL_ID: '789', LEVEL_UP_CHANNEL_ID: '000' }))
      .not.toThrow()
  })
  it('rejects a config with missing WELCOME_CHANNEL_ID', () => {
    expect(() => parseConfig({ VERIFIED_ROLE_ID: '456', MOD_LOG_CHANNEL_ID: '789', LEVEL_UP_CHANNEL_ID: '000' }))
      .toThrow()
  })
})

describe('config schema — boundaries', () => {
  it('rejects empty string channel IDs', () =>
    expect(() => parseConfig({ WELCOME_CHANNEL_ID: '', VERIFIED_ROLE_ID: '456', MOD_LOG_CHANNEL_ID: '789', LEVEL_UP_CHANNEL_ID: '000' }))
      .toThrow())
  it('rejects null values', () =>
    expect(() => parseConfig({ WELCOME_CHANNEL_ID: null, VERIFIED_ROLE_ID: '456', MOD_LOG_CHANNEL_ID: '789', LEVEL_UP_CHANNEL_ID: '000' }))
      .toThrow())
})
```

---

### Layer 3 — Integration Tests

Tests exercise the **full command handler → storage → response** path. Discord objects (`Client`, `Guild`, `Channel`, `Interaction`, `GuildMember`, `Message`) are hand-crafted factory mocks — not mocked at the module level. The storage layer points to a temp directory, not `data/`.

**The rule for integration test assertions**: assert on **what the user sees** (the reply embed content, the DM sent, the role assigned), never on how it was achieved.

---

#### `tests/integration/rules.test.ts` — core contracts

```ts
// Contract: rules added by an admin appear in the list; non-admins are rejected.
// Contract: removing a rule by index removes only that rule, preserving others.
// Contract: clearing all rules produces an empty list.

describe('/rules', () => {
  it('CONTRACT: added rule appears in list', async () => { ... })
  it('CONTRACT: removed rule no longer appears in list', async () => { ... })
  it('CONTRACT: remaining rules after remove preserve their text and order', async () => { ... })
  it('CONTRACT: clear results in an empty rules embed', async () => { ... })

  it('BOUNDARY: add to empty list works (list was empty)', async () => { ... })
  it('BOUNDARY: remove index 0 (first rule)', async () => { ... })
  it('BOUNDARY: remove last index', async () => { ... })
  it('BOUNDARY: remove out-of-range index replies with an error, not a crash', async () => { ... })

  it('BEHAVIOUR: non-admin receives ephemeral permission error', async () => { ... })
  it('BEHAVIOUR: list on empty rules shows a helpful "no rules set" message', async () => { ... })
})
```

---

#### `tests/integration/onboarding.test.ts`

```ts
// Contract: new member receives a welcome message with a verify button.
// Contract: clicking verify assigns the configured role and disables the button.
// Contract: already-verified member does not receive a second welcome.

describe('Onboarding', () => {
  it('CONTRACT: welcome embed is sent to the configured channel on join', async () => { ... })
  it('CONTRACT: welcome embed contains a verify button', async () => { ... })
  it('CONTRACT: verify button click assigns the verified role', async () => { ... })
  it('CONTRACT: verify button is disabled after click', async () => { ... })

  it('BOUNDARY: member who already has the role does not get a second welcome', async () => { ... })
  it('BOUNDARY: welcome channel ID missing from config → logs error, does not crash', async () => { ... })

  it('BEHAVIOUR: the welcome message names the joining member', async () => { ... })
})
```

---

#### `tests/integration/music.test.ts`

```ts
// Contract: /play defers reply immediately (does not wait for yt-dlp).
// Contract: /play on a full queue (20 songs) rejects with an error, does not enqueue.
// Contract: /stop clears the queue and disconnects from voice.
// Contract: /skip advances to next song; if queue is empty after skip, bot leaves voice.

describe('Music', () => {
  it('CONTRACT: /play defers reply before resolving track', async () => { ... })
  it('CONTRACT: /play resolves track and edits reply with song title', async () => { ... })
  it('CONTRACT: /play on full queue replies with queue-full error', async () => { ... })
  it('CONTRACT: /stop clears queue and disconnects', async () => { ... })
  it('CONTRACT: /skip with next song plays the next song', async () => { ... })
  it('CONTRACT: /skip on last song leaves voice channel', async () => { ... })

  it('BOUNDARY: /play when user is not in a voice channel → ephemeral error', async () => { ... })
  it('BOUNDARY: /play with unavailable video (yt-dlp returns error) → informative reply', async () => { ... })
  it('BOUNDARY: /play when yt-dlp times out (>30s) → timeout error reply', async () => { ... })
  it('BOUNDARY: /skip when nothing is playing → graceful error', async () => { ... })

  it('BEHAVIOUR: /queue shows song titles in order', async () => { ... })
  it('BEHAVIOUR: /nowplaying shows current song title', async () => { ... })
})
```

---

#### `tests/integration/leveling.test.ts`

```ts
// Contract: a message grants XP in the range [15, 25].
// Contract: a second message within 60s grants no additional XP.
// Contract: reaching the xpRequired threshold fires a level-up announcement.

describe('Leveling', () => {
  it('CONTRACT: message grants XP between 15 and 25', async () => { ... })
  it('CONTRACT: XP is persisted (survives a storage reload)', async () => { ... })
  it('CONTRACT: second message within 60s grants 0 additional XP', async () => { ... })
  it('CONTRACT: message after 60s grants XP again', async () => { ... })
  it('CONTRACT: reaching level threshold sends announcement to level-up channel', async () => { ... })

  it('BOUNDARY: first-ever message from a new user creates their XP record', async () => { ... })
  it('BOUNDARY: level-up announcement fires at exactly the threshold, not before', async () => { ... })
  it('BOUNDARY: bot messages do not grant XP', async () => { ... })
})
```

---

#### `tests/integration/moderation.test.ts`

```ts
// Contract: /warn persists the warning to warnings.json and DMs the warned user.
// Contract: all mod actions post an embed to the mod-log channel.
// Contract: non-moderator cannot use mod commands.

describe('Moderation', () => {
  it('CONTRACT: /warn persists warning to storage', async () => { ... })
  it('CONTRACT: /warn DMs the warned user with the reason', async () => { ... })
  it('CONTRACT: /warn posts to mod-log channel', async () => { ... })
  it('CONTRACT: /warnings shows full warning history for a user', async () => { ... })

  it('BOUNDARY: /warnings with no prior warnings shows empty history, not a crash', async () => { ... })
  it('BOUNDARY: /warn user who has left the server → storage still records it', async () => { ... })

  it('BEHAVIOUR: non-moderator receives ephemeral permission error on /warn', async () => { ... })
  it('BEHAVIOUR: /kick confirmation embed shows username and reason', async () => { ... })
})
```

---

#### `tests/integration/reminders.test.ts`

```ts
// Contract: a reminder fires after the specified duration.
// Contract: reminders survive a process restart (loaded from disk on startup).
// Contract: reminders overdue by >5min are delivered with a delay notice.

describe('Reminders', () => {
  it('CONTRACT: reminder fires at or after the scheduled time', async () => { ... })
  it('CONTRACT: reminder is removed from storage after firing', async () => { ... })
  it('CONTRACT: reminders are re-loaded from disk on scheduler init', async () => { ... })
  it('CONTRACT: overdue reminder (>5min) DM includes delay notice', async () => { ... })

  it('BOUNDARY: parseTimeString("0m") is rejected at command time, not at fire time', async () => { ... })
  it('BOUNDARY: multiple pending reminders all fire correctly (no collision)', async () => { ... })
})
```

---

#### `tests/integration/polls.test.ts`

```ts
// Contract: each button click increments exactly one option's tally.
// Contract: the same user clicking the same option twice counts only once.
// Contract: tally is stored in the embed itself (survives bot restart).

describe('Polls', () => {
  it('CONTRACT: click increments tally in embed footer', async () => { ... })
  it('CONTRACT: duplicate click from same user does not increment', async () => { ... })
  it('CONTRACT: different users clicking different options tally independently', async () => { ... })

  it('BOUNDARY: /poll with 1 option is rejected at creation', async () => { ... })
  it('BOUNDARY: /poll with 6 options (>5) is rejected at creation', async () => { ... })
  it('BOUNDARY: clicking button after poll has expired returns graceful error', async () => { ... })
})
```

---

#### `tests/integration/counting.test.ts`

```ts
// Contract: valid sequence advances the count.
// Contract: wrong number resets count to 0 and posts a message naming the offender.
// Contract: same user twice resets count to 0.
// Contract: non-numeric messages in the counting channel reset the count.

describe('Counting', () => {
  it('CONTRACT: correct number from new user advances count', async () => { ... })
  it('CONTRACT: wrong number resets count and announces the reset', async () => { ... })
  it('CONTRACT: same user twice resets count', async () => { ... })
  it('CONTRACT: non-numeric message resets count', async () => { ... })

  it('BOUNDARY: first valid message is "1" (advancing from 0)', async () => { ... })
  it('BOUNDARY: bot messages in counting channel are ignored', async () => { ... })
  it('BOUNDARY: decimal numbers ("5.0") are treated as invalid', async () => { ... })
})
```

---

### Layer 4 — E2E (manual, pre-release only)

Run before each phase is deployed to production. Requires a real Discord test server + dev bot token.

| Flow | Pass criteria |
|---|---|
| Full onboarding | Member joins → welcome appears → button click → role visible on member |
| Music | `/play` → audio heard in voice channel → `/skip` → next song plays → `/stop` → bot leaves |
| Moderation | `/ban` test account → account cannot rejoin → mod-log embed appears |

Not automated — Discord's rate limits and live voice requirements make CI E2E impractical.

---

### Test Infrastructure

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      thresholds: { lines: 80, functions: 80, branches: 75 },
      exclude: ['tests/**', 'src/deploy-commands.ts', 'src/index.ts'],
    },
  },
})
```

```ts
// tests/helpers/testStorage.ts
// Redirects all storage reads/writes to a per-test temp directory.
// Each test gets a clean slate — no shared state between tests.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let tempDir: string

export function initTestStorage() {
  tempDir = mkdtempSync(join(tmpdir(), 'bot-test-'))
  process.env.DATA_DIR = tempDir
}
export function resetStorage() {
  rmSync(tempDir, { recursive: true, force: true })
  initTestStorage()
}
```

**Run tests:**
```bash
bun run test            # all tests
bun run test:watch      # watch mode during development (run before writing code)
bun run test:coverage   # coverage report
bun run typecheck       # tsc --noEmit type-check (no runtime, just types)
bun run lint            # ESLint
```

---

## Phased Roadmap

| Phase | Modules | Goal |
|---|---|---|
| 1 — Core | Onboarding, Rules, Music | Working bot with essential features |
| 2 — Community | Self-assignable roles, Leveling/XP, Moderation | Server management and engagement |
| 3 — Fun & Utils | Polls, Reminders, Birthdays, Trivia, Mini-games, Counting | Full-featured community bot |
