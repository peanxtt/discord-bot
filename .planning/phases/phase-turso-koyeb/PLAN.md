# Phase Plan: Turso Migration + Koyeb Deployment

**Goal:** Replace the local JSON file storage with Turso (LibSQL) so data persists across restarts on Koyeb's free tier, then deploy the bot to Koyeb with GitHub Actions CI/CD.

**Why this order matters:**
1. Storage migration first — Koyeb has no persistent disk, so deploying before migrating means data loss on every restart
2. Config env-var promotion second — `data/config.json` also lives on disk and must be lifted to env vars
3. Deployment last — once storage is solid, deployment is just wiring secrets

---

## Pre-flight Checks

Before starting, verify:
- [ ] `bun run test` — all tests pass on current code
- [ ] `bun run typecheck` — clean
- You have a Turso account (free at turso.tech — no credit card required)
- You have a Koyeb account (free at koyeb.com — no credit card required)

---

## Part 1 — Turso Storage Migration

### Task 1.1 — Add @libsql/client dependency

```bash
bun add @libsql/client
```

Then remove `write-file-atomic` since it won't be needed after migration:
```bash
bun remove write-file-atomic
```

Also remove the unused type package:
```bash
bun remove @types/write-file-atomic
```

Verify `package.json` reflects the changes.

---

### Task 1.2 — Create `src/storage/db.ts`

Replace `json-store.ts` role with a new Turso client module. Create `src/storage/db.ts`:

```typescript
import { createClient, type Client } from '@libsql/client'

let _client: Client | null = null

export function getDb(): Client {
  if (!_client) {
    const url = process.env['TURSO_URL']
    if (!url) throw new Error('TURSO_URL env var is required')
    _client = createClient({
      url,
      authToken: process.env['TURSO_AUTH_TOKEN'],
    })
  }
  return _client
}

/** Reset the singleton — used in tests to get a fresh in-memory DB between runs. */
export function resetDbClient(): void {
  _client = null
}

/** Create tables if they don't exist. Call once on startup before client.login(). */
export async function initDb(): Promise<void> {
  const db = getDb()
  await db.batch([
    `CREATE TABLE IF NOT EXISTS guild_rules (
       guild_id TEXT NOT NULL PRIMARY KEY,
       rules    TEXT NOT NULL DEFAULT '[]'
     )`,
    `CREATE TABLE IF NOT EXISTS guild_roles (
       guild_id  TEXT NOT NULL PRIMARY KEY,
       assignable TEXT NOT NULL DEFAULT '[]'
     )`,
  ], 'write')
}
```

**Key design decisions:**
- Singleton with `resetDbClient()` hook — tests call this between runs to get a clean in-memory DB
- `TURSO_AUTH_TOKEN` is optional (not needed for local `file:` URLs used in tests)
- `initDb()` uses `batch()` so both tables are created in one round-trip
- Schema stores JSON arrays as TEXT — minimal change from the existing `readJson/writeJson` approach

---

### Task 1.3 — Update `src/config.ts` — add Turso env vars + promote config.json to env

Two changes:

**A) Add Turso vars to `envSchema`:**

```typescript
const envSchema = z.object({
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN is required'),
  GUILD_ID: z.string().min(1, 'GUILD_ID is required'),
  CLIENT_ID: z.string().min(1, 'CLIENT_ID is required'),
  TURSO_URL: z.string().min(1, 'TURSO_URL is required'),
  TURSO_AUTH_TOKEN: z.string().optional(),   // not required for local dev with file: URL
  // Guild config — promoted from data/config.json
  WELCOME_CHANNEL_ID: z.string().min(1, 'WELCOME_CHANNEL_ID is required'),
  VERIFIED_ROLE_ID: z.string().min(1, 'VERIFIED_ROLE_ID is required'),
  MOD_LOG_CHANNEL_ID: z.string().min(1, 'MOD_LOG_CHANNEL_ID is required'),
  LEVEL_UP_CHANNEL_ID: z.string().min(1, 'LEVEL_UP_CHANNEL_ID is required'),
})
```

**B) Delete `configFileSchema` and `loadConfig()`** — they're no longer needed. Callers that used `loadConfig()` now read directly from `loadEnv()`.

Find all `loadConfig()` call sites: `grep -r "loadConfig" src/` — update them to use `loadEnv()` instead.

**Update `BotEnv` export** — remove `BotConfig` type entirely.

---

### Task 1.4 — Update `.env.example`

```
BOT_TOKEN=your_bot_token_here
GUILD_ID=your_guild_id_here
CLIENT_ID=your_application_client_id_here

TURSO_URL=file:./data/local.db
TURSO_AUTH_TOKEN=

WELCOME_CHANNEL_ID=your_channel_id_here
VERIFIED_ROLE_ID=your_role_id_here
MOD_LOG_CHANNEL_ID=your_channel_id_here
LEVEL_UP_CHANNEL_ID=your_channel_id_here
```

Note: `TURSO_URL=file:./data/local.db` lets developers run locally without a Turso cloud account — the `@libsql/client` supports local SQLite file URLs.

---

### Task 1.5 — Migrate `src/modules/rules/storage.ts`

The current `readRules` is synchronous. After migration it becomes async:

```typescript
import { getDb } from '../../storage/db.ts'

export async function readRules(guildId: string): Promise<string[]> {
  const db = getDb()
  const result = await db.execute({
    sql: 'SELECT rules FROM guild_rules WHERE guild_id = ?',
    args: [guildId],
  })
  if (result.rows.length === 0) return []
  return JSON.parse(result.rows[0]['rules'] as string) as string[]
}

export async function writeRules(guildId: string, rules: string[]): Promise<void> {
  const db = getDb()
  await db.execute({
    sql: 'INSERT OR REPLACE INTO guild_rules (guild_id, rules) VALUES (?, ?)',
    args: [guildId, JSON.stringify(rules)],
  })
}
```

---

### Task 1.6 — Migrate `src/modules/roles/storage.ts`

Same pattern:

```typescript
import { getDb } from '../../storage/db.ts'

export async function readAssignableRoles(guildId: string): Promise<string[]> {
  const db = getDb()
  const result = await db.execute({
    sql: 'SELECT assignable FROM guild_roles WHERE guild_id = ?',
    args: [guildId],
  })
  if (result.rows.length === 0) return []
  return JSON.parse(result.rows[0]['assignable'] as string) as string[]
}

export async function writeAssignableRoles(guildId: string, ids: string[]): Promise<void> {
  const db = getDb()
  await db.execute({
    sql: 'INSERT OR REPLACE INTO guild_roles (guild_id, assignable) VALUES (?, ?)',
    args: [guildId, JSON.stringify(ids)],
  })
}
```

---

### Task 1.7 — Update `src/modules/rules/commands.ts` — await async reads

`readRules` is now async. Add `await` at every call site:

- `handleRulesAdd`: `const rules = await readRules(interaction.guildId!)`
- `handleRulesList`: `const rules = await readRules(interaction.guildId!)`
- `handleRulesRemove`: `const rules = await readRules(interaction.guildId!)`
- `handleRulesClear`: already writes, no read needed

---

### Task 1.8 — Update `src/modules/roles/commands.ts` — await async reads

`readAssignableRoles` is now async. Add `await` at every call site:

- `handleRolesMenu`: `const allIds = await readAssignableRoles(guildId)`
- `handleRolesSelect`: `const assignable = new Set(await readAssignableRoles(guildId))`
- `handleConfigAdd`: `const ids = await readAssignableRoles(guildId)`
- `handleConfigRemove`: `const ids = await readAssignableRoles(guildId)`
- `handleConfigList`: `const ids = await readAssignableRoles(guildId)`

---

### Task 1.9 — Update `src/index.ts` — call `initDb()` on startup

Add `initDb()` call before `client.login()`:

```typescript
import { initDb } from './storage/db.ts'

// ... existing module registrations ...

await initDb()
await client.login(env.BOT_TOKEN)
```

Also remove the import of `drainWriteQueue` — it no longer exists.
Remove the `SIGTERM` handler's `drainWriteQueue()` call (the Turso client doesn't need draining).

---

### Task 1.10 — Update test helpers

**Replace `tests/helpers/testStorage.ts` with `tests/helpers/testDb.ts`:**

```typescript
import { resetDbClient } from '../../src/storage/db.ts'
import { initDb } from '../../src/storage/db.ts'

export async function resetDb(): Promise<void> {
  // Point to a fresh in-memory SQLite DB for this test run
  process.env['TURSO_URL'] = 'file::memory:?cache=shared'
  delete process.env['TURSO_AUTH_TOKEN']
  resetDbClient()
  await initDb()
}
```

**Note:** `file::memory:?cache=shared` is an in-memory SQLite URL supported by `@libsql/client`. Each test run gets a clean schema via `initDb()`.

---

### Task 1.11 — Update integration tests

Three files need updating: `tests/integration/rules.test.ts`, `tests/integration/roles.test.ts`, `tests/integration/onboarding.test.ts`

**Pattern change in each `beforeEach`:**

```typescript
// Before
import { resetStorage } from '../helpers/testStorage'
beforeEach(async () => {
  resetStorage()
  // ...
})

// After
import { resetDb } from '../helpers/testDb'
beforeEach(async () => {
  await resetDb()
  // ...
})
```

**Additional change in `roles.test.ts`** — direct `readAssignableRoles` calls are now async:

```typescript
// Before (line 64)
const ids = readAssignableRoles('guild-123')
expect(ids.filter(...)).toHaveLength(1)

// After
const ids = await readAssignableRoles('guild-123')
expect(ids.filter(...)).toHaveLength(1)
```

Same fix for line 93: `expect(readAssignableRoles(...))` → `expect(await readAssignableRoles(...))`

---

### Task 1.12 — Delete `src/storage/json-store.ts`

Once all call sites are migrated, delete the file:

```bash
rm src/storage/json-store.ts
```

Run `bun run typecheck` to confirm no remaining imports.

---

### Task 1.13 — Verify migration

```bash
bun run typecheck   # must be clean
bun run test        # all tests must pass
```

Fix any compilation errors before continuing to Part 2.

---

## Part 2 — Koyeb Deployment

### Task 2.1 — Create Turso database

1. Go to turso.tech, sign up (free, no credit card)
2. Create a new database — pick a region close to your users (e.g. `sin` for Southeast Asia)
3. Get the connection values:
   ```bash
   # After installing turso CLI:
   turso db show <db-name> --url    # → libsql://xxx.turso.io
   turso db tokens create <db-name> # → your auth token
   ```
   Or copy them from the Turso dashboard under the database → Connect tab.

Keep these safe — you'll add them as Koyeb secrets.

---

### Task 2.2 — Update Dockerfile

Remove the volume-related comment (the `data/` dir is no longer needed for storage):

```dockerfile
FROM oven/bun:1-alpine

RUN apk add --no-cache yt-dlp ffmpeg python3

WORKDIR /app

COPY package.json bun.lockb ./
RUN bun install --frozen-lockfile --production

COPY src/ ./src/
COPY tsconfig.json ./

CMD ["bun", "run", "src/index.ts"]
```

The `[mounts]` section in `fly.toml` can be ignored — it's only relevant if you redeploy to Fly.io later.

---

### Task 2.3 — Create `.github/workflows/deploy.yml`

```yaml
name: Test & Deploy

on:
  push:
    branches:
      - main

jobs:
  test:
    name: Test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies
        run: bun install --frozen-lockfile

      - name: Type check
        run: bun run typecheck

      - name: Run tests
        run: bun run test

  deploy:
    name: Deploy to Koyeb
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Install Koyeb CLI
        run: curl -fsSL https://raw.githubusercontent.com/koyeb/koyeb-cli/main/install.sh | sh

      - name: Deploy
        run: |
          koyeb service redeploy ${{ secrets.KOYEB_SERVICE_ID }}
        env:
          KOYEB_TOKEN: ${{ secrets.KOYEB_TOKEN }}
```

---

### Task 2.4 — Koyeb first-time setup

Do this once in the Koyeb dashboard:

1. **Create a new service**
   - Source: GitHub → select your repo → branch: `main`
   - Builder: Dockerfile
   - Region: closest to you (e.g. Washington D.C. or Frankfurt)

2. **Set environment variables** in the service settings:
   | Variable | Value |
   |---|---|
   | `BOT_TOKEN` | Your Discord bot token |
   | `GUILD_ID` | Your Discord server ID |
   | `CLIENT_ID` | Your Discord application client ID |
   | `TURSO_URL` | `libsql://your-db.turso.io` |
   | `TURSO_AUTH_TOKEN` | Your Turso auth token |
   | `WELCOME_CHANNEL_ID` | Channel ID for welcome messages |
   | `VERIFIED_ROLE_ID` | Role ID to assign on onboarding |
   | `MOD_LOG_CHANNEL_ID` | Channel ID for mod logs |
   | `LEVEL_UP_CHANNEL_ID` | Channel ID for level-up announcements |

3. **Set instance type:** nano (free)

4. **Deploy** — Koyeb builds the Docker image and starts the bot

5. **Get service ID** for CI/CD:
   - In the service page URL: `https://app.koyeb.com/services/<service-id>`
   - Or via CLI: `koyeb service list`

---

### Task 2.5 — Add GitHub secrets

In your GitHub repo → Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `KOYEB_TOKEN` | From Koyeb dashboard → API → Create token |
| `KOYEB_SERVICE_ID` | From step 2.4 above |

---

### Task 2.6 — Register slash commands

After first successful deployment, run locally once:

```bash
bun run deploy-commands
```

This registers `/roles`, `/rules`, etc. with Discord. Only needs re-running when commands change.

---

### Task 2.7 — Smoke test

1. Check Koyeb service logs — look for `[bot] Ready — logged in as YourBot#1234`
2. In Discord, run `/rules list` — should return "No rules have been set yet."
3. Run `/rules add text:Hello world` — should reply "Rule 1 added."
4. Run `/rules list` again — should show the rule
5. Restart the Koyeb service (in dashboard → restart) — run `/rules list` again — rule should still be there (confirming Turso persistence)

---

## Rollback Plan

If Turso is unreachable:
- The bot will fail on `initDb()` before logging in — it won't start with broken DB
- Fix: verify `TURSO_URL` and `TURSO_AUTH_TOKEN` are set correctly in Koyeb env vars

If you need to revert to JSON storage temporarily:
- Keep the old `json-store.ts` on a git branch
- `git revert` the migration commit

---

## Post-Migration: Local Dev

Update your local `.env`:
```
TURSO_URL=file:./data/local.db
TURSO_AUTH_TOKEN=
```

With `file:` URLs, `@libsql/client` creates a local SQLite file — no network calls, no Turso account needed for local development. The `data/local.db` file is gitignored via `data/`.
