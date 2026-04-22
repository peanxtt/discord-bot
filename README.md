# Discord Bot

A modular Discord bot built with [discord.js v14](https://discord.js.org/) and [Bun](https://bun.sh/), written in TypeScript. Designed for community servers with self-contained feature modules.

## Features

| Module | Description |
|---|---|
| **Onboarding** | Sends a welcome message when a new member joins |
| **Rules** | Slash commands to display and manage server rules |
| **Roles** | Self-assignable roles via slash commands |
| **Music** | Voice channel music playback via yt-dlp with a per-guild queue |

## Tech Stack

- **Runtime:** Bun
- **Language:** TypeScript (ESM)
- **Discord library:** discord.js v14
- **Audio:** @discordjs/voice + @discordjs/opus + yt-dlp-wrap
- **Storage:** JSON files (written atomically via write-file-atomic)
- **Config validation:** Zod
- **Testing:** Vitest
- **Linting:** ESLint + typescript-eslint

## Project Structure

```
discord-bot/
├── src/
│   ├── index.ts              # Entry point — registers modules, starts bot
│   ├── client.ts             # discord.js Client singleton
│   ├── config.ts             # Env + config.json validation (Zod)
│   ├── deploy-commands.ts    # Registers slash commands with Discord API
│   └── modules/
│       ├── onboarding/       # Welcome message on member join
│       ├── rules/            # /rules slash command module
│       ├── roles/            # Self-assignable roles module
│       └── music/            # Voice + queue music playback module
├── src/storage/
│   └── json-store.ts         # Atomic JSON read/write helper
├── tests/
│   ├── unit/                 # Unit tests (config validation, queue logic)
│   ├── integration/          # Module-level integration tests
│   └── helpers/              # Shared mock factories (interaction, member, etc.)
├── data/                     # Runtime JSON data (gitignored)
├── docs/                     # Developer notes and session handoffs
├── .env.example              # Required environment variable template
├── fly.toml                  # Fly.io deployment config
└── Dockerfile                # Container build (Bun base image)
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) >= 1.0
- A Discord application + bot token ([Discord Developer Portal](https://discord.com/developers/applications))
- `yt-dlp` installed and on PATH (for music features)

### Setup

1. Clone the repo and install dependencies:
   ```bash
   bun install
   ```

2. Copy `.env.example` to `.env` and fill in your values:
   ```bash
   cp .env.example .env
   ```

   | Variable | Description |
   |---|---|
   | `BOT_TOKEN` | Bot token from the Discord Developer Portal |
   | `GUILD_ID` | Your Discord server (guild) ID |
   | `CLIENT_ID` | Your application's client ID |

3. Create `data/config.json` with channel/role IDs:
   ```json
   {
     "WELCOME_CHANNEL_ID": "123456789",
     "VERIFIED_ROLE_ID": "123456789",
     "MOD_LOG_CHANNEL_ID": "123456789",
     "LEVEL_UP_CHANNEL_ID": "123456789"
   }
   ```

4. Register slash commands with Discord:
   ```bash
   bun run deploy-commands
   ```

5. Start the bot:
   ```bash
   bun run dev       # development (hot reload)
   bun run start     # production
   ```

## Scripts

| Command | Description |
|---|---|
| `bun run dev` | Start with hot reload |
| `bun run start` | Start in production mode |
| `bun run deploy-commands` | Register slash commands with Discord |
| `bun run typecheck` | Run TypeScript type checking |
| `bun run lint` | Run ESLint |
| `bun run test` | Run all tests |
| `bun run test:coverage` | Run tests with coverage report |

## Deployment

The bot ships with a `Dockerfile` and `fly.toml` for deployment on [Fly.io](https://fly.io). See [CLAUDE.md](./CLAUDE.md) for a summary of free hosting options.

## License

MIT
