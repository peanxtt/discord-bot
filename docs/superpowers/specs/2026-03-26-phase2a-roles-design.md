# Phase 2a — Self-Assignable Roles Design Spec

**Date:** 2026-03-26
**Project:** Private Discord Server Bot — Phase 2a
**Stack:** TypeScript (strict), Bun runtime, discord.js v14
**Depends on:** Phase 1 (json-store, config loader, bot scaffold)

---

## Overview

Members can self-assign roles from a curated list using a single `/roles` command. Admins manage the list via `/roles config` subcommands. Admin commands are invisible to non-admins via Discord's `defaultMemberPermissions` flag and intended to be run in a bot-managed private `#bot-admin` channel created on first startup.

---

## Architecture

Follows Phase 1 module conventions exactly. New module: `src/modules/roles/`.

```
src/modules/roles/
├── index.ts       # ClientReady hook (admin channel), slash command builder, single InteractionCreate listener
├── commands.ts    # handleRolesMenu, handleRolesSelect, handleConfigAdd, handleConfigRemove, handleConfigList
└── storage.ts     # Zod schema, readAssignableRoles(guildId), writeAssignableRoles(guildId, ids)

data/
└── roles.json     # { "[guildId]": { "assignable": ["role-id-1", "role-id-2"] } }

tests/
├── helpers/
│   └── mockSelectMenu.ts          # createMockSelectMenuInteraction factory (new)
└── integration/
    └── roles.test.ts
```

---

## Admin Channel Bootstrap

On `Events.ClientReady`, the bot:

1. Resolves the guild via `client.guilds.cache.get(process.env['GUILD_ID'] ?? '')`. If the guild is not in cache (returns `undefined`), log `[roles] Warning: guild not found in cache — skipping #bot-admin setup` and return. The `ClientReady` event fires after guilds are fully populated, so `undefined` here means `GUILD_ID` is misconfigured.
2. Looks for a channel named `bot-admin` using `guild.channels.cache.find(c => c.name === 'bot-admin')` — `find` by name, not `get` by ID.
3. If found: does nothing (idempotent).
4. If not found: creates a text channel `bot-admin` with:
   - `@everyone` — deny `PermissionFlagsBits.ViewChannel`
   - Administrator members — allow `ViewChannel`, `SendMessages`, `ReadMessageHistory`
5. Logs `[roles] Created #bot-admin channel`.

If the bot lacks `ManageChannels`: log `[roles] Warning: cannot create #bot-admin — missing ManageChannels permission` and continue. Channel creation is best-effort; it does not block startup.

---

## Interaction Routing (index.ts)

A **single** `InteractionCreate` listener, matching the existing pattern in `rules/index.ts`:

```ts
client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isStringSelectMenu() && interaction.customId === 'roles:select') {
    await handleRolesSelect(interaction)
    return
  }
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'roles') return

  const sub = interaction.options.getSubcommand()
  // route to config handlers...
})
```

Both branches wrapped in the same top-level try/catch.

---

## Permission Model

Admin commands use `defaultMemberPermissions: PermissionFlagsBits.Administrator` on the `SlashCommandBuilder`. This causes Discord to hide the commands entirely from non-admin users in the command picker. **No runtime `isAdmin()` check is added in the handler functions** — Discord enforces the permission at the API level. This is a deliberate divergence from the `rules` module's runtime check approach; the two approaches achieve the same result, but `defaultMemberPermissions` is cleaner for commands that should be fully invisible.

---

## Commands

### `handleRolesMenu(interaction: ChatInputCommandInteraction): Promise<void>`

Called when a member runs `/roles` (no subcommand).

1. Read `readAssignableRoles(interaction.guildId!)`.
2. Filter out stale IDs not present in `interaction.guild!.roles.cache`.
3. If the filtered list is empty: `interaction.reply({ content: 'No self-assignable roles have been set up yet.', ephemeral: true })` — no components.
4. Build a `StringSelectMenuBuilder`:
   - `customId: 'roles:select'`
   - `min_values: 0` — allows full deselection (empty submission removes all assignable roles the member holds)
   - `max_values: <filtered count>`
   - Options: one per role. Label = role name. If the member already holds the role, prefix the label with `✓ `.
5. Wrap in `ActionRowBuilder<StringSelectMenuBuilder>`.
6. `interaction.reply({ content: 'Select your roles:', components: [row], ephemeral: true })` — pass the builder instance directly (discord.js serialises internally, same pattern as `EmbedBuilder` in rules module).

### `handleRolesSelect(interaction: StringSelectMenuInteraction): Promise<void>`

Called when the select menu is submitted.

1. `const desired = new Set(interaction.values)` — selected role IDs (empty Set = full deselect).
2. `const assignable = new Set(readAssignableRoles(interaction.guildId!))`.
3. `const currentHeld` = member's roles that are in `assignable`.
4. `const toAdd` = desired roles not in `currentHeld`.
5. `const toRemove` = `currentHeld` roles not in `desired`.
6. Call `member.roles.add([...toAdd])` and `member.roles.remove([...toRemove])` if non-empty. These calls are made independently — if one throws (e.g. role above bot's highest role), it is caught by the top-level try/catch; partial application is acceptable.
7. `interaction.update({ content: toAdd.size + toRemove.size > 0 ? 'Roles updated.' : 'No changes made.', components: [] })` — clears the menu after submission.

`interaction.update` modifies the original ephemeral message in-place; `ephemeral` is not re-specified on `update`.

### `handleConfigAdd(interaction: ChatInputCommandInteraction): Promise<void>`

- `defaultMemberPermissions: PermissionFlagsBits.Administrator` (set on builder in `index.ts`)
- Option: `.addRoleOption(opt => opt.setName('role').setDescription('Role to add').setRequired(true))`
- Retrieve: `const role = interaction.options.getRole('role', true)`
- Read list, append `role.id` if not present, write back.
- Reply ephemeral: `"✅ @RoleName added to self-assignable roles."` or `"ℹ @RoleName is already in the list."`

### `handleConfigRemove(interaction: ChatInputCommandInteraction): Promise<void>`

- Same `defaultMemberPermissions` and `addRoleOption` pattern.
- Remove `role.id` from list if present, write back.
- Reply ephemeral: `"✅ @RoleName removed."` or `"ℹ @RoleName was not in the list."`

### `handleConfigList(interaction: ChatInputCommandInteraction): Promise<void>`

- Read list. Resolve each ID via `interaction.guild!.roles.cache.get(id)`.
- Empty list: reply ephemeral `"No self-assignable roles configured yet."` (no embed).
- Non-empty: reply ephemeral with an `EmbedBuilder` — title `"Self-Assignable Roles"`, description = numbered list. Stale IDs shown as `⚠ Unknown role (id: xxx)`.

---

## Storage

**File:** `data/roles.json` — scoped per guild, matching all other storage modules.

```json
{
  "guild-id-1": { "assignable": ["role-id-1", "role-id-2"] }
}
```

**Zod schemas** defined in `src/modules/roles/storage.ts`:

```ts
const GuildRolesSchema = z.object({ assignable: z.array(z.string()) })
const RolesFileSchema = z.record(z.string(), GuildRolesSchema)
```

**`readAssignableRoles(guildId: string): string[]`**

```ts
const raw = readJson<unknown>('roles.json', {})
const parsed = RolesFileSchema.safeParse(raw)
const data = parsed.success ? parsed.data : {}
return data[guildId]?.assignable ?? []
```

If `safeParse` fails (corrupt file), the whole file falls back to `{}`, meaning all guilds get `[]` — same graceful-fallback pattern as `config.ts`.

**`writeAssignableRoles(guildId: string, ids: string[]): Promise<void>`**

```ts
const raw = readJson<unknown>('roles.json', {})
const parsed = RolesFileSchema.safeParse(raw)
const data = parsed.success ? parsed.data : {}
data[guildId] = { assignable: ids }
return writeJson('roles.json', data)
```

---

## Error Handling

| Scenario | Handling |
|---|---|
| Bot lacks `ManageRoles` when toggling | Caught in top-level try/catch; reply ephemeral `"Something went wrong managing your roles. Please try again."` — intentionally uses the same generic message as other modules to avoid leaking internals |
| Bot lacks `ManageChannels` on startup | Log warning, skip channel creation, continue |
| Role deleted from Discord but still in `roles.json` | Silently filtered from menu; not auto-cleaned from JSON |
| Full deselect (`interaction.values = []`) | `desired` = empty Set → `toRemove` = all assignable roles member holds |
| Role above bot's highest role | Caught in top-level try/catch; same generic error reply |

Top-level catch (single listener, same as rules module):
```ts
} catch (err) {
  console.error('[roles]', err)
  const msg = 'Something went wrong managing your roles. Please try again.'
  if (!interaction.replied && !interaction.deferred)
    await interaction.reply({ content: msg, ephemeral: true })
}
```

---

## Test Helpers Required

### Extend `tests/helpers/mockInteraction.ts`

Add `getRole` to the `options` object:
```ts
getRole: vi.fn((name: string) => (options[name] as { id: string; name: string } | null | undefined) ?? null),
```

Add `remove` to `member.roles`:
```ts
roles: {
  cache: new Map(),
  add: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn().mockResolvedValue(undefined),  // ← new
},
```

### New: `tests/helpers/mockSelectMenu.ts`

```ts
export interface MockSelectMenuOptions {
  customId: string
  values: string[]           // selected role IDs
  userId?: string
  guildId?: string
  memberId?: string
  currentRoleIds?: string[]  // roles the member already holds (for diff testing)
}

export function createMockSelectMenuInteraction(opts: MockSelectMenuOptions): StringSelectMenuInteraction
```

The returned mock includes:
- `customId`, `values`, `guildId`, `user.id`
- `member.roles.cache` — pre-populated `Map<string, { id: string }>` seeded from `currentRoleIds` (each entry `{ id }` where the key equals `id`)
- `member.roles.add: vi.fn().mockResolvedValue(undefined)`
- `member.roles.remove: vi.fn().mockResolvedValue(undefined)`
- `update: vi.fn().mockResolvedValue(undefined)`
- `reply: vi.fn().mockResolvedValue(undefined)`
- `replied: false`
- `deferred: false`
- `isStringSelectMenu: vi.fn().mockReturnValue(true)`
- `isChatInputCommand: vi.fn().mockReturnValue(false)`

---

## Testing Strategy

All tests in `tests/integration/roles.test.ts`. Use the `resetStorage()` + dynamic re-import pattern from `rules.test.ts`:

```ts
beforeEach(async () => {
  resetStorage()
  const mod = await import('../../src/modules/roles/commands.ts?t=' + Date.now())
  handleRolesMenu = mod.handleRolesMenu
  // ...
})
```

Tests labelled CONTRACT, BOUNDARY, or BEHAVIOUR:

- CONTRACT: `/roles config add` → role ID in `readAssignableRoles(guildId)`
- CONTRACT: `/roles config remove` → role ID gone from `readAssignableRoles(guildId)`
- CONTRACT: select with new role ID → `member.roles.add` called with that ID
- CONTRACT: select without a currently-held role → `member.roles.remove` called
- CONTRACT: `values = []` → `member.roles.remove` called for all currently-held assignable roles
- BOUNDARY: add duplicate role → `readAssignableRoles` returns list without duplicates
- BOUNDARY: remove non-present role → no throw, "was not in the list" reply
- BOUNDARY: `/roles` with empty configured list → reply has no `components`, content contains "No self-assignable roles"
- BOUNDARY: stale role ID — configure a role ID that is absent from `interaction.guild.roles.cache` → that ID absent from the select menu options
- BEHAVIOUR: held roles shown with `✓ ` prefix — assert on the first component row's select menu options: `reply.mock.calls[0][0].components[0].components[0].options.find(o => o.label.startsWith('✓'))` (builders are passed as instances; access `.options` directly on the `StringSelectMenuBuilder`)

Admin channel bootstrap is not unit-tested — verified manually on deploy.

---

## Wiring Changes (existing files)

**`src/index.ts`** — add `registerRolesModule(client)` alongside existing module registrations.

**`src/deploy-commands.ts`** — add `rolesCommand.toJSON()` to the `commands` array.

---

## Deploy Notes

Bot needs `Manage Roles` and `Manage Channels` Discord permissions. Run `bun run deploy-commands` after deploy.
