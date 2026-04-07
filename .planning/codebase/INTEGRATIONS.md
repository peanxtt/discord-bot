# External Integrations

**Analysis Date:** 2026-04-07

This bot integrates with Discord's API as its primary external service, uses YouTube audio via a system binary (`yt-dlp`), and persists all state to local JSON files on a mounted volume. There are no third-party SaaS databases, no message queues, and no observability platforms currently wired in.

## APIs & External Services

**Discord:**
- Discord Gateway API — real-time event stream (guild member joins, slash command interactions, voice state changes)
  - SDK/Client: `discord.js` ^14.17.0 (`src/client.ts`, `src/index.ts`)
  - Auth: `BOT_TOKEN` env var
  - Privileged intents enabled: `GuildMembers`, `MessageContent` (must be enabled in Discord Developer Portal)
  - Slash command deployment: `src/deploy-commands.ts` — registers commands to a single guild via `Routes.applicationGuildCommands`

- Discord REST API — used for slash command registration
  - Client: `REST` from `discord.js` (`src/deploy-commands.ts`)
  - Auth: `BOT_TOKEN` env var

**YouTube (via yt-dlp):**
- Audio stream resolution for the music module
  - Client: `yt-dlp-wrap` ^2.3.12 wraps the system `yt-dlp` binary (`src/modules/music/player.ts`)
  - System dependencies: `yt-dlp` binary and `ffmpeg` must be present at runtime
  - No API key required; `yt-dlp` handles YouTube access directly
  - Supports direct URLs and search queries (`ytsearch1:` prefix)
  - Timeout: 30,000 ms per resolve call

## Data Storage

**Databases:**
- None — no SQL or NoSQL database

**File Storage (primary persistence layer):**
- Local JSON files in `data/` directory (`src/storage/json-store.ts`)
  - Read: synchronous `readFileSync` with fallback on missing/corrupt files
  - Write: async, atomic via `write-file-atomic`, per-file write queue to prevent concurrent corruption
  - Data directory: `DATA_DIR` env var or `./data` (default)
  - In production: `/app/data` is a Fly.io persistent Volume (`bot_data`), not part of the Docker image
  - Known JSON files:
    - `data/config.json` — bot configuration (channel/role IDs); read at startup by `src/config.ts:loadConfig()`
    - `data/rules.json` — server rules text; read/written by `src/modules/rules/storage.ts`

**Caching:**
- None (no Redis or in-memory cache layer)

## Authentication & Identity

**Auth Provider:**
- Discord bot token only
  - Set as `BOT_TOKEN` env var
  - Used in `src/index.ts` via `client.login(env.BOT_TOKEN)` and in `src/deploy-commands.ts` via `rest.setToken(env.BOT_TOKEN)`
  - Validated at startup by Zod schema in `src/config.ts`

## Monitoring & Observability

**Error Tracking:**
- None (no Sentry, Datadog, etc.)

**Logs:**
- `console.log` / `console.error` throughout source files
- Key log points: bot ready event (`src/index.ts`), unhandled rejections, uncaught exceptions, SIGTERM
- No structured logging library

## CI/CD & Deployment

**Hosting:**
- Fly.io — configuration in `fly.toml`
  - App name: `my-discord-bot`
  - Primary region: `sin` (Singapore)
  - Deploy strategy: `immediate` (volume single-attach constraint)
  - Persistent volume: `bot_data` → `/app/data`

**CI Pipeline:**
- Not detected (no `.github/workflows/`, no CircleCI, etc.)

**Docker:**
- `Dockerfile` at repo root
- Base image: `oven/bun:1-alpine`
- System packages installed: `yt-dlp`, `ffmpeg`, `python3`
- Production-only install: `bun install --frozen-lockfile --production`
- Source copied as-is; Bun executes TypeScript directly

## Environment Configuration

**Required env vars (validated at startup):**
- `BOT_TOKEN` — Discord bot token
- `GUILD_ID` — Discord server/guild ID (used for scoped slash command registration)
- `CLIENT_ID` — Discord application client ID

**Optional env vars:**
- `DATA_DIR` — override path for JSON data files (defaults to `./data`)
- `NODE_ENV` — set to `"production"` in `fly.toml` [env] block

**Secrets location:**
- `.env` file for local development (not committed; `.env.example` documents required keys)
- Fly.io secrets for production (`fly secrets set BOT_TOKEN=...`)

## Webhooks & Callbacks

**Incoming:**
- Discord Gateway WebSocket connection (managed by `discord.js` — not a webhook endpoint)

**Outgoing:**
- None (no outbound webhooks configured)

---

*Integration audit: 2026-04-07*
