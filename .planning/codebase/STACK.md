# Technology Stack

**Analysis Date:** 2026-04-07

This is a Discord bot written in TypeScript and executed directly by the Bun runtime — there is no compilation step. Bun acts as both the runtime and the package manager. The project uses ESM modules throughout (`"type": "module"` in `package.json`).

## Languages

**Primary:**
- TypeScript 5.5+ — all source code in `src/` and `tests/`

**Secondary:**
- None (no JavaScript files in `src/`)

## Runtime

**Environment:**
- Bun 1.x (Alpine-based Docker image `oven/bun:1-alpine`)
- Bun runs TypeScript directly — no tsc compilation or bundling required
- Node.js compatibility layer used for some built-ins (`node:fs`, `node:path`)

**Package Manager:**
- pnpm (lockfile: `pnpm-lock.yaml` — present)
- Note: Dockerfile references `bun.lockb` (Bun lockfile), but the repo currently only has `pnpm-lock.yaml`. Local dev uses pnpm; Docker build expects `bun.lockb`.

## Frameworks

**Core:**
- `discord.js` ^14.17.0 — primary Discord API client, slash commands, embeds, REST
- `@discordjs/voice` ^0.17.0 — voice channel connection and audio playback
- `@discordjs/opus` ^0.9.0 — Opus audio codec, native addon required by `@discordjs/voice`

**Validation:**
- `zod` ^3.23.0 — runtime schema validation for env vars (`src/config.ts`) and `config.json`

**Testing:**
- `vitest` ^3.0.0 — test runner (configured in `vitest.config.ts`)
- `@vitest/coverage-v8` ^3.0.0 — V8-based coverage provider

**Build/Dev:**
- No build step — Bun executes TypeScript source directly
- `bun --watch` for hot-reload dev mode (`npm run dev`)
- `typescript` ^5.5.0 — type checking only via `tsc --noEmit` (`npm run typecheck`)

## Key Dependencies

**Critical:**
- `discord.js` ^14.17.0 — entire bot interaction model (slash commands, events, REST)
- `@discordjs/voice` ^0.17.0 — music playback pipeline; audio player, voice connections, audio resources
- `yt-dlp-wrap` ^2.3.12 — thin Node.js wrapper around the system `yt-dlp` binary for YouTube audio resolution (`src/modules/music/player.ts`)
- `zod` ^3.23.0 — config and env validation; used in `src/config.ts`

**Infrastructure:**
- `dotenv` ^16.4.0 — loads `.env` file at startup (`import 'dotenv/config'` in `src/index.ts` and `src/deploy-commands.ts`)
- `write-file-atomic` ^6.0.0 — atomic JSON file writes to prevent corruption; used in `src/storage/json-store.ts`

## Configuration

**Environment:**
- Env vars loaded from `.env` via `dotenv`
- `.env.example` documents required vars: `BOT_TOKEN`, `GUILD_ID`, `CLIENT_ID`
- Validated at startup with Zod in `src/config.ts`; process exits on invalid config
- Optional: `DATA_DIR` env var overrides the data directory (defaults to `./data`)

**Runtime config file:**
- `data/config.json` — stores Discord channel/role IDs: `WELCOME_CHANNEL_ID`, `VERIFIED_ROLE_ID`, `MOD_LOG_CHANNEL_ID`, `LEVEL_UP_CHANNEL_ID`
- Loaded and Zod-validated by `src/config.ts:loadConfig()`

**Build:**
- `tsconfig.json` — strict TypeScript, ESNext target, `bundler` module resolution, `bun-types`, `noEmit: true`
- `.eslintrc.json` — `@typescript-eslint/recommended` + type-aware rules, `no-explicit-any: error`, `no-floating-promises: error`
- `vitest.config.ts` — test globals, setup file at `tests/setup.ts`, V8 coverage with 80% line/function threshold

## Platform Requirements

**Development:**
- Bun runtime installed locally
- System binaries: `yt-dlp`, `ffmpeg` (required for music features at runtime)
- `.env` file with `BOT_TOKEN`, `GUILD_ID`, `CLIENT_ID`

**Production:**
- Deployed to Fly.io (`fly.toml`, region: `sin`)
- Docker image: `oven/bun:1-alpine` with `apk add yt-dlp ffmpeg python3`
- Persistent data volume: Fly.io Volume `bot_data` mounted at `/app/data`
- Deploy strategy: `immediate` (stops old VM before new one starts; required because volume can only attach to one VM)

---

*Stack analysis: 2026-04-07*
