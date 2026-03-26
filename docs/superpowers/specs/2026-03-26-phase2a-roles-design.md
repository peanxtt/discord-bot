# Phase 2a — Self-Assignable Roles Design Spec

**Date:** 2026-03-26
**Project:** Private Discord Server Bot — Phase 2a
**Stack:** TypeScript (strict), Bun runtime, discord.js v14
**Depends on:** Phase 1 (json-store, config loader, bot scaffold)

---

## Overview

Members can self-assign roles from a curated list using a single `/roles` command. Admins manage the list via `/roles config` subcommands. All admin commands are invisible to non-admins (Discord `defaultMemberPermissions`) and intended to be run in a bot-managed private `#bot-admin` channel created on first startup.

---

## Architecture

Follows Phase 1 module conventions exactly. New module: `src/modules/roles/`.

```
src/modules/roles/
├── index.ts       # ClientReady hook (admin channel), slash command builder, interaction router
├── commands.ts    # handleRolesMenu, handleRolesSelect, handleConfigAdd, handleConfigRemove, handleConfigList
└── storage.ts     # readAssignableRoles, writeAssignableRoles

data/
└── roles.json     # { "assignable": ["role-id-1", "role-id-2"] }

tests/integration/
└── roles.test.ts
```

---

## Admin Channel Bootstrap

On `Events.ClientReady`, the bot:

1. Looks for an existing channel named `bot-admin` in the guild (`guild.channels.cache.find`).
2. If found: does nothing (idempotent).
3. If not found: creates a text channel named `bot-admin` with two permission overwrites:
   - `@everyone` — deny `ViewChannel`
   - Role with `Administrator` flag — allow `ViewChannel`, `SendMessages`, `ReadMessageHistory`
4. Logs `[roles] Created #bot-admin channel` to console.

If the bot lacks `ManageChannels` permission, it logs a warning and continues — the channel creation is best-effort.

---

## Commands

### `/roles` — Everyone

Replies **ephemerally** with a `StringSelectMenuBuilder` listing all configured self-assignable roles.

- Roles the invoking member already holds are prefixed with `✓`.
- `min_values: 0`, `max_values: all configured roles` — allows full deselection.
- If no roles are configured: reply with `"No self-assignable roles have been set up yet."` (ephemeral).
- If any configured role ID no longer exists in the guild: silently exclude it from the menu (stale data defence).

On select menu submission (`customId: 'roles:select'`):
1. Diff: desired set (what user selected) vs current set (roles member already holds from the assignable list).
2. Add roles in desired but not current.
3. Remove roles in current but not desired.
4. Reply with `"Roles updated."` (ephemeral). If nothing changed: `"No changes made."`.

### `/roles config add @role` — Admin only

- `defaultMemberPermissions: PermissionFlagsBits.Administrator`
- Reads `roles.json`, appends the role ID if not already present, writes back.
- Replies ephemeral: `"@RoleName added to self-assignable roles."` or `"@RoleName is already in the list."`

### `/roles config remove @role` — Admin only

- `defaultMemberPermissions: PermissionFlagsBits.Administrator`
- Reads `roles.json`, removes the role ID if present, writes back.
- Replies ephemeral: `"@RoleName removed."` or `"@RoleName was not in the list."`

### `/roles config list` — Admin only

- `defaultMemberPermissions: PermissionFlagsBits.Administrator`
- Reads `roles.json`, resolves each ID to a role name via `guild.roles.cache`.
- Replies ephemeral with a numbered embed listing configured roles.
- If empty: `"No self-assignable roles configured yet."`
- Stale IDs (role deleted from Discord): shown as `⚠ Unknown role (id: xxx)`.

---

## Storage

**File:** `data/roles.json`

```json
{ "assignable": ["role-id-1", "role-id-2"] }
```

`src/modules/roles/storage.ts` wraps `readJson`/`writeJson` from Phase 1's `json-store.ts`:

```ts
export function readAssignableRoles(): string[]
export function writeAssignableRoles(ids: string[]): Promise<void>
```

---

## Error Handling

| Scenario | Handling |
|---|---|
| Bot lacks `ManageRoles` permission when toggling | Reply: `"I don't have permission to manage roles. Please check my role permissions."` (ephemeral) |
| Bot lacks `ManageChannels` on startup | Log warning, skip channel creation, continue |
| Role deleted from Discord but still in `roles.json` | Silently filtered from menu; not auto-cleaned from JSON (harmless, cleaned on next config remove) |
| Select menu submitted with no options (full deselect) | Remove all assignable roles the member currently holds |
| `/roles config add` with a role above the bot's highest role | Discord API will reject the role assignment — reply: `"I can't manage that role (it's above my highest role)."` |

---

## Data Flow

```
/roles
  → readAssignableRoles()
  → guild.roles.cache (filter stale)
  → build StringSelectMenuBuilder
  → reply ephemeral

roles:select interaction
  → parse selected IDs
  → diff against member.roles.cache
  → member.roles.add(toAdd) / member.roles.remove(toRemove)
  → update reply

/roles config add @role
  → readAssignableRoles()
  → append if not present
  → writeAssignableRoles()
  → reply ephemeral

ClientReady
  → guild.channels.cache.find('bot-admin')
  → if missing: guild.channels.create({ name: 'bot-admin', permissionOverwrites: [...] })
```

---

## Testing Strategy

**Integration tests** (`tests/integration/roles.test.ts`) — mocked discord.js, real storage via `testStorage` helper.

Tests labelled CONTRACT, BOUNDARY, or BEHAVIOUR:

- CONTRACT: `/roles config add` → role appears in select menu
- CONTRACT: `/roles config remove` → role removed from select menu
- CONTRACT: role selection assigns the role to the member
- CONTRACT: deselecting a role removes it from the member
- BOUNDARY: `/roles config add` with already-present role is idempotent
- BOUNDARY: `/roles config remove` on non-present role replies gracefully
- BOUNDARY: `/roles` with empty configured list shows "no roles" message
- BOUNDARY: stale role ID silently excluded from menu
- BEHAVIOUR: roles the member already holds shown with `✓` prefix

Admin channel bootstrap is **not unit-tested** (requires live Discord API guild/channel creation) — verified manually on deploy.

---

## Deploy Notes

No new env vars or config.json fields required. The bot needs `Manage Roles` and `Manage Channels` Discord permissions granted in the server.

After deploying, run `bun run deploy-commands` to register the updated `/roles` command with its subcommands.
