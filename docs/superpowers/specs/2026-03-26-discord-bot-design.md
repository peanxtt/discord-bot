# Discord Bot Design Spec

**Date:** 2026-03-26
**Project:** Private Discord Server Bot
**Stack:** TypeScript, Node.js, discord.js v14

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

| Purpose | Library |
|---|---|
| Discord API | `discord.js v14` |
| Voice audio | `@discordjs/voice` |
| YouTube audio | `yt-dlp-wrap` (shells out to `yt-dlp` binary for stream URL) |
| Audio encoding | `@discordjs/opus`, `ffmpeg-static` |
| TypeScript runtime (dev) | `tsx` |
| Config/env | `dotenv` |
| Atomic file writes | `write-file-atomic` (prevents JSON corruption on crash mid-write) |
| Runtime validation | `zod` (validates JSON files and config on startup) |
| Testing | `vitest` |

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
FROM node:20-alpine
# yt-dlp and ffmpeg available directly via apk on Alpine
RUN apk add --no-cache yt-dlp ffmpeg
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY dist/ ./dist/
CMD ["node", "dist/index.js"]
```

### Command Registration

Slash commands must be registered with Discord's API once before they appear. Run this after any command changes:

```bash
npx tsx src/deploy-commands.ts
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

### Deploy
```bash
fly launch     # first time
fly deploy     # subsequent deploys
```

Fly.io free tier provides 3 shared VMs — sufficient for a single persistent bot process.

---

## Testing Strategy — TDD + Testing Trophy

### Philosophy

Tests are written **before** the code they cover. No test is written or altered solely to make a failing test pass — every test must describe a real behavior that would break if the implementation regressed.

**Kent C. Dodds' Testing Trophy** applied to this bot:

```
        ▲
       /E2E\         ← few: full bot against real test server
      /──────\
     /        \
    / Integrat \     ← most tests: command handlers + storage
   /  ion tests \    ← mock Discord API, use real app logic
  /──────────────\
 /   Unit tests   \  ← pure functions only: formulas, queue, parsers
/──────────────────\
  Static Analysis   ← TypeScript strict + ESLint (catches bugs for free)
```

**The golden rule**: the more a test resembles how the software is actually used, the more confidence it gives. Integration tests are the sweet spot — they test real behavior without the brittleness of E2E.

### TDD Workflow

For every feature:
1. Write a failing test that describes the expected behavior
2. Run → red
3. Write the minimum code to pass
4. Refactor without breaking tests
5. Repeat

**What NOT to test**: implementation details. Never assert that `writeFile` was called — assert that after `rules add "no spam"`, the rules list includes that rule.

---

### Layer 1 — Static Analysis (free, always on)

```json
// tsconfig.json
{ "compilerOptions": { "strict": true, "noUncheckedIndexedAccess": true } }
```

```bash
# .eslintrc — catches no-floating-promises, no-explicit-any, etc.
@typescript-eslint/recommended + plugin:@typescript-eslint/recommended-requiring-type-checking
```

---

### Layer 2 — Unit Tests (pure logic, no Discord dependency)

Framework: **Vitest**

Only test functions that are pure (input → output, no side effects, no I/O):

| Test file | What it covers |
|---|---|
| `tests/unit/xp.formula.test.ts` | `xpRequired(level)` returns correct threshold at every level boundary |
| `tests/unit/xp.cooldown.test.ts` | `shouldGrantXP(lastMessageAt, now)` respects 60s cooldown |
| `tests/unit/queue.test.ts` | enqueue, dequeue, peek, isEmpty, max-size enforcement |
| `tests/unit/reminder.parse.test.ts` | `parseTimeString("30m")` → ms, edge cases ("1h30m", "90s", garbage input) |
| `tests/unit/reminder.due.test.ts` | `isDue(reminder, now)` and overdue-by-5min detection |
| `tests/unit/counting.test.ts` | `isValidNext(current, input)` — correct number, same-user check |
| `tests/unit/config.validation.test.ts` | Zod schema rejects missing keys, wrong types |

---

### Layer 3 — Integration Tests (largest slice, highest value)

Tests exercise the full command handler + storage path. Discord's `Client`, `Guild`, `Channel`, and `Interaction` objects are mocked using hand-crafted factory helpers — **not** framework-level mocks of Discord internals.

```
tests/
├── helpers/
│   ├── mockInteraction.ts   # createMockInteraction(commandName, options)
│   ├── mockMember.ts        # createMockMember(overrides)
│   └── mockMessage.ts       # createMockMessage(overrides)
├── integration/
│   ├── rules.test.ts
│   ├── music.test.ts
│   ├── onboarding.test.ts
│   ├── leveling.test.ts
│   ├── moderation.test.ts
│   ├── polls.test.ts
│   ├── reminders.test.ts
│   └── counting.test.ts
└── unit/
    └── (see above)
```

**Example integration test (rules module):**
```ts
// tests/integration/rules.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { handleRulesAdd, handleRulesList } from '../../src/modules/rules/commands'
import { createMockInteraction } from '../helpers/mockInteraction'
import { resetStorage } from '../helpers/testStorage'

beforeEach(() => resetStorage()) // wipe data/ between tests

describe('/rules add', () => {
  it('adds a rule and confirms it is listed', async () => {
    const addInteraction = createMockInteraction('rules', { subcommand: 'add', text: 'No spam' })
    await handleRulesAdd(addInteraction)

    const listInteraction = createMockInteraction('rules', { subcommand: 'list' })
    await handleRulesList(listInteraction)

    expect(listInteraction.reply).toHaveBeenCalledWith(
      expect.objectContaining({ embeds: [expect.objectContaining({ description: expect.stringContaining('No spam') })] })
    )
  })

  it('rejects non-admin users', async () => {
    const interaction = createMockInteraction('rules', { subcommand: 'add', text: 'x', isAdmin: false })
    await handleRulesAdd(interaction)
    expect(interaction.reply).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('permission'), ephemeral: true })
    )
  })
})
```

**Key integration test scenarios by module:**

| Module | Critical test scenarios |
|---|---|
| Onboarding | New member → welcome message sent to correct channel; already-verified member → no duplicate message |
| Rules | add/list/remove/clear cycle; non-admin blocked; empty rules list handled |
| Music | `/play` defers reply, resolves track, joins voice; queue max-size enforced; skip clears current and plays next; stop clears queue and disconnects |
| Leveling | XP granted after message; cooldown prevents double-grant; level-up fires announcement at correct threshold |
| Moderation | `/warn` persists to warnings.json and logs to mod-log; non-moderator blocked |
| Reminders | Reminder stored; fires at correct time; overdue reminders on restart get delay prefix |
| Counting | Valid count advances; invalid count resets and announces; same-user-twice resets |
| Polls | Button tally increments correctly; duplicate votes not counted; buttons disabled after poll ends |
| Trivia | First correct answer disables buttons; wrong answer does not disable |

---

### Layer 4 — E2E (few, manual, real test server)

Run manually before each major phase release. Requires a real Discord test server and a separate dev bot token.

| Flow | Steps |
|---|---|
| Full onboarding | Join test server → verify welcome appears → click button → confirm role assigned |
| Music end-to-end | `/play` in voice channel → audio audible → `/skip` → `/stop` leaves channel |
| Moderation | `/ban` test account → confirm ban takes effect → check mod-log embed |

No automated E2E in CI — the Discord API rate limits and the need for a real voice connection make automation impractical for a private bot.

---

### Test Infrastructure

```
tests/
├── setup.ts              # Global: vi.mock for discord.js Client, set test env vars
├── helpers/
│   ├── mockInteraction.ts
│   ├── mockMember.ts
│   ├── mockMessage.ts
│   └── testStorage.ts    # Redirects data/ reads/writes to a temp dir in tests
└── vitest.config.ts
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    coverage: { provider: 'v8', thresholds: { lines: 80, functions: 80 } },
  },
})
```

**Coverage target**: 80% lines/functions — but coverage is a floor, not a goal. A test that pads coverage without asserting meaningful behavior fails the TDD rule and should be removed.

**Run tests:**
```bash
npm test              # run all tests
npm run test:watch    # watch mode during development
npm run test:coverage # coverage report
```

---

## Phased Roadmap

| Phase | Modules | Goal |
|---|---|---|
| 1 — Core | Onboarding, Rules, Music | Working bot with essential features |
| 2 — Community | Self-assignable roles, Leveling/XP, Moderation | Server management and engagement |
| 3 — Fun & Utils | Polls, Reminders, Birthdays, Trivia, Mini-games, Counting | Full-featured community bot |
