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
    └── reminders.json        # Pending reminders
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

- Audio source: YouTube via `yt-dlp-wrap` + `@distube/ytdl-core`
- Voice: `@discordjs/voice`
- Queue: in-memory per guild (`Map<guildId, Song[]>`)
- Auto-leaves voice channel when queue empties

---

### Phase 2 — Community

#### Self-Assignable Roles
- `/roles` — displays a button/select menu of available roles
- Members can pick and toggle roles (e.g. interests, game tags)
- Available roles configured via `data/config.json`

#### Leveling / XP
- Earns XP on every message (configurable cooldown to prevent spam farming)
- Levels up at XP thresholds (e.g. 100xp per level, scaling)
- Level-up triggers a channel announcement and optional role reward
- `/rank` — shows a member's current level and XP
- Persisted to `data/xp.json`

#### Moderation
| Command | Permission | Description |
|---|---|---|
| `/warn [user] [reason]` | Moderator | Log a warning, DM the user |
| `/kick [user] [reason]` | Moderator | Kick member from server |
| `/ban [user] [reason]` | Moderator | Ban member |
| `/timeout [user] [duration]` | Moderator | Timeout (mute) a member |

- All mod actions logged to a configured `#mod-log` channel

---

### Phase 3 — Fun & Utilities

#### Polls
- `/poll [question] [option1] [option2] ...` — creates an embed with reaction voting
- Max 5 options

#### Reminders
- `/remind me in [duration] [message]` — bot DMs the user after the duration
- Stored in `data/reminders.json`, checked on an interval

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

---

## Key Libraries

| Purpose | Library |
|---|---|
| Discord API | `discord.js v14` |
| Voice audio | `@discordjs/voice` |
| YouTube audio | `yt-dlp-wrap` + `@distube/ytdl-core` |
| Audio encoding | `@discordjs/opus`, `ffmpeg-static` |
| TypeScript runtime (dev) | `tsx` |
| Config/env | `dotenv` |

---

## Error Handling

| Scenario | Handling |
|---|---|
| YouTube search fails | Reply: "Couldn't find that track, try again" |
| Bot not in voice channel | Reply: "Join a voice channel first" |
| Missing permissions | Reply with descriptive error, log to console |
| Unhandled promise rejection | Global handler logs error, process stays alive |
| Bot crash | Fly.io auto-restarts the process |

Global handlers:
```ts
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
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
```

### Dockerfile
```dockerfile
FROM node:20-alpine
RUN apk add --no-cache python3 ffmpeg
RUN pip3 install yt-dlp
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY dist/ ./dist/
CMD ["node", "dist/index.js"]
```

### Secrets (set via CLI)
```bash
fly secrets set BOT_TOKEN=xxx
fly secrets set GUILD_ID=xxx
fly secrets set WELCOME_CHANNEL_ID=xxx
fly secrets set VERIFIED_ROLE_ID=xxx
```

### Deploy
```bash
fly launch     # first time
fly deploy     # subsequent deploys
```

Fly.io free tier provides 3 shared VMs — sufficient for a single persistent bot process.

---

## Phased Roadmap

| Phase | Modules | Goal |
|---|---|---|
| 1 — Core | Onboarding, Rules, Music | Working bot with essential features |
| 2 — Community | Self-assignable roles, Leveling/XP, Moderation | Server management and engagement |
| 3 — Fun & Utils | Polls, Reminders, Birthdays, Trivia, Mini-games, Counting | Full-featured community bot |
