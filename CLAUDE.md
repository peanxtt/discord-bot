# CLAUDE.md — Developer Guide

Rules and conventions for developing this Discord bot. Read this before making any changes.

## Architecture Overview

The bot is **module-based**: each feature lives in `src/modules/<name>/` and exposes a `register<Name>Module(client)` function called from `src/index.ts`. Modules are self-contained — they own their commands, event listeners, and storage.

## Key Conventions

### Module Structure

Every module follows this pattern:
- `index.ts` — exports `register<Name>Module(client)`, wires up event listeners and command handlers
- `commands.ts` — slash command builder definitions
- `storage.ts` — module-specific read/write helpers (if the module has persistence)

Do not mix concerns across modules. If two modules need shared data, put it in `src/storage/` and import from there.

### Storage

- All persistent data lives in `data/` as JSON files.
- Always read/write via `src/storage/json-store.ts` — never use `fs` directly. This ensures atomic writes (no torn reads under concurrent updates).
- `data/` is gitignored. Never commit runtime data files.

### Config

- Runtime secrets (tokens, IDs) live in `.env` — validated by Zod on startup via `loadEnv()`.
- Guild-specific config (channel/role IDs) lives in `data/config.json` — validated by `loadConfig()`.
- If `loadEnv()` fails, the process exits immediately with a clear error. This is intentional.

### TypeScript

- Strict mode is on. No `any` without justification.
- All source files are `.ts`, ESM (`"type": "module"` in package.json).
- Run `bun run typecheck` before committing.

### Testing

- Tests live in `tests/unit/` (pure logic) and `tests/integration/` (module behaviour with mocks).
- Use the mock factories in `tests/helpers/` — do not duplicate mock logic.
- Do not mock the JSON store in integration tests; use `testStorage.ts` helper instead.
- Run `bun run test` to verify everything passes.

### Slash Commands

- Command builders are defined in `commands.ts` of each module.
- After adding or changing any command, run `bun run deploy-commands` to push changes to Discord.
- Commands are guild-scoped (faster propagation than global commands).

### Error Handling

- Never silently swallow errors. Log at minimum.
- Use `console.error` for unexpected failures; `console.log` for routine events.
- The global `unhandledRejection` and `uncaughtException` handlers in `index.ts` are the last resort — don't rely on them for expected error paths.

## What NOT to Do

- Don't import `discord.js` Client directly — always import the singleton from `src/client.ts`.
- Don't write to `data/` with raw `fs` — use `json-store.ts`.
- Don't add global state outside of the module that owns it.
- Don't skip the Zod schema when adding new env vars or config fields.
- Don't commit `.env` or `data/` files.

## Adding a New Module

1. Create `src/modules/<name>/index.ts` with a `register<Name>Module(client)` export.
2. Add command builders in `commands.ts` if needed.
3. Add storage helpers in `storage.ts` if the module persists data.
4. Import and call `register<Name>Module(client)` in `src/index.ts`.
5. Run `bun run deploy-commands` if you added slash commands.
6. Add integration tests in `tests/integration/<name>.test.ts`.

## Free Hosting Options

The bot needs a persistent process (not serverless) because it holds a WebSocket connection to Discord and manages voice state.

| Option | Free Tier | Notes |
|---|---|---|
| **Fly.io** | 3 shared-cpu VMs, 256 MB RAM each | Already configured (`fly.toml` + `Dockerfile`). Best choice — persistent volume support for `data/`. Singapore region (`sin`) pre-set. |
| **Railway** | $5 credit/month (hobby) | Supports Dockerfile deploys. Volume mounts available. Easy GitHub integration. |
| **Render** | Free web service (spins down after 15 min idle) | Not ideal — Discord bots need always-on. Use a paid instance or keep-alive ping workaround. |
| **Oracle Cloud Free Tier** | Always-free ARM VMs (4 core, 24 GB RAM) | Most powerful free option. Run directly with `bun run start` or via Docker. Requires manual setup. |
| **Google Cloud Run** | Not suitable | Serverless — not appropriate for persistent WebSocket bots. |

**Recommended path:** Fly.io. The config is already in place. Deploy with:
```bash
fly auth login
fly launch --no-deploy   # first time only, to link the app
fly secrets set BOT_TOKEN=... GUILD_ID=... CLIENT_ID=...
fly deploy
```

For the `data/` volume (needed for JSON storage persistence):
```bash
fly volumes create bot_data --size 1 --region sin
```
