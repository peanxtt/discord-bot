# Deployment Guide — Turso + Koyeb

This bot uses **Turso** (cloud SQLite) for persistent storage and **Koyeb** for hosting. Both have free tiers with no credit card required.

---

## Prerequisites

- GitHub account with the bot repo
- [Turso account](https://turso.tech) — free, no credit card
- [Koyeb account](https://koyeb.com) — free, no credit card

---

## Part 1 — Set Up Turso Database

### 1. Install the Turso CLI

```bash
# macOS / Linux / WSL
curl -sSfL https://get.tur.so/install.sh | bash

# Reload shell after install
source ~/.bashrc   # or ~/.zshrc
```

### 2. Log in and create a database

```bash
turso auth login

# Create a database (pick a region close to your users)
# Regions: ams, cdg, fra, gru, hkg, iad, lax, nrt, ord, sea, sin, syd
turso db create discord-bot --location sin
```

### 3. Get connection details

```bash
turso db show discord-bot --url
# → libsql://discord-bot-<username>.turso.io

turso db tokens create discord-bot
# → your auth token (copy it — shown once)
```

Keep these values for Part 2.

---

## Part 2 — Deploy to Koyeb

### 1. Create a new service

1. Go to [app.koyeb.com](https://app.koyeb.com) → **Create Service**
2. Source: **GitHub** → select your repo → branch: `main`
3. Builder: **Dockerfile** (auto-detected)
4. Instance: **nano** (free tier)
5. Region: closest to your Turso DB region

### 2. Set environment variables

In the service settings → **Environment variables**, add all of these:

| Variable | Value |
|---|---|
| `BOT_TOKEN` | Your Discord bot token |
| `GUILD_ID` | Your Discord server ID |
| `CLIENT_ID` | Your Discord application client ID |
| `TURSO_URL` | `libsql://discord-bot-<username>.turso.io` |
| `TURSO_AUTH_TOKEN` | Your Turso auth token |
| `WELCOME_CHANNEL_ID` | Channel ID for welcome messages |
| `VERIFIED_ROLE_ID` | Role ID assigned on verification |
| `MOD_LOG_CHANNEL_ID` | Channel ID for mod logs |
| `LEVEL_UP_CHANNEL_ID` | Channel ID for level-up announcements |

> **Finding Discord IDs:** Enable Developer Mode (User Settings → Advanced → Developer Mode), then right-click any channel/role → Copy ID.

### 3. Deploy

Click **Deploy**. Koyeb builds the Docker image (~2 min first time) and starts the bot.

Check the **Logs** tab — you should see:
```
[bot] Ready — logged in as YourBot#1234
```

### 4. Register slash commands

Run this once locally after the bot is live (and again whenever commands change):

```bash
# Make sure your local .env has BOT_TOKEN, GUILD_ID, CLIENT_ID set
bun run deploy-commands
```

### 5. Smoke test

In Discord, try:
1. `/rules list` → "No rules have been set yet."
2. `/rules add text:Be excellent to each other` → "Rule 1 added."
3. `/rules list` → shows the rule
4. Restart the service in Koyeb dashboard → `/rules list` again → rule persists ✓

---

## Part 3 — Set Up CI/CD (GitHub Actions)

After the first manual deployment, automate future deploys.

### 1. Get a Koyeb API token

Koyeb dashboard → **Settings** → **API** → **Create token** → copy it.

### 2. Get your service ID

From the service URL: `https://app.koyeb.com/services/<service-id>` — copy the UUID.

Or via CLI:
```bash
# Install Koyeb CLI
curl -fsSL https://raw.githubusercontent.com/koyeb/koyeb-cli/main/install.sh | sh
~/.koyeb/bin/koyeb service list
```

### 3. Add GitHub secrets

In your repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

| Secret | Value |
|---|---|
| `KOYEB_TOKEN` | Koyeb API token from step 1 |
| `KOYEB_SERVICE_ID` | Service UUID from step 2 |

### 4. Push to trigger CI/CD

The workflow at `.github/workflows/deploy.yml` runs automatically on every push to `main`:
1. Installs deps and runs `bun run typecheck`
2. Runs `bun run test` (60 tests)
3. If both pass → triggers a Koyeb redeploy

```bash
git push origin main
# → GitHub Actions runs tests → deploys on green
```

Check progress in the **Actions** tab of your GitHub repo.

---

## Local Development

For local development, `@libsql/client` supports local SQLite files — no Turso account needed:

```env
# .env
BOT_TOKEN=your_token
GUILD_ID=your_guild_id
CLIENT_ID=your_client_id
TURSO_URL=file:./data/local.db
TURSO_AUTH_TOKEN=
WELCOME_CHANNEL_ID=your_channel_id
VERIFIED_ROLE_ID=your_role_id
MOD_LOG_CHANNEL_ID=your_channel_id
LEVEL_UP_CHANNEL_ID=your_channel_id
```

Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
bun run dev
```

The `data/local.db` file is gitignored. Schema is auto-created on startup via `initDb()`.

---

## Troubleshooting

**Bot deploys but doesn't appear online**
- Check Koyeb logs for startup errors
- Verify all env vars are set — a missing required var causes `process.exit(1)` with a clear error message

**"TURSO_URL env var is required" error**
- The `TURSO_URL` env var is not set in Koyeb → add it in Service → Environment variables

**Rules/roles reset after redeploy**
- This should not happen with Turso — data is stored in the cloud DB, not on the container
- If it does: verify `TURSO_URL` points to your cloud DB, not `file:` (file URLs are local to the container)

**Slash commands not showing in Discord**
- Run `bun run deploy-commands` locally — this must be re-run after any command changes
- Commands are guild-scoped and appear immediately after registration
