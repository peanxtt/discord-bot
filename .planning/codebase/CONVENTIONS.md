# Coding Conventions

**Analysis Date:** 2026-04-07

This codebase is a TypeScript Discord bot using Bun as the runtime. Code style is enforced via ESLint with `@typescript-eslint/recommended` and `recommended-requiring-type-checking`. There is no Prettier config — formatting is informal but consistent across files (2-space indentation, single quotes, no trailing commas). All source imports use explicit `.ts` extensions, which is required by the `allowImportingTsExtensions` compiler flag.

---

## TypeScript Configuration

**Key strictness flags enabled (`tsconfig.json`):**
- `strict: true` — full strict mode
- `noUncheckedIndexedAccess: true` — array/map index access yields `T | undefined`
- `noImplicitReturns: true` — all code paths must return
- `noFallthroughCasesInSwitch: true` — switch cases must be exhaustive
- `exactOptionalPropertyTypes: true` — optional props cannot be set to `undefined` explicitly
- `target/module: ESNext` with `moduleResolution: bundler`

**ESLint rules (`/.eslintrc.json`):**
- `@typescript-eslint/no-explicit-any: error` — `any` is banned
- `@typescript-eslint/no-floating-promises: error` — all Promises must be awaited or explicitly voided
- `@typescript-eslint/switch-exhaustiveness-check: error` — switch must cover all union members
- `@typescript-eslint/consistent-type-imports: error` — type-only imports must use `import type`

**Example of consistent-type-imports in practice (`src/modules/rules/commands.ts`):**
```typescript
import type { ChatInputCommandInteraction } from 'discord.js'
import { EmbedBuilder } from 'discord.js'
```

---

## Naming Patterns

**Files:**
- `kebab-case` for all files: `json-store.ts`, `deploy-commands.ts`, `mock-interaction.ts`
- Module entry points are always `index.ts`
- Test files: `<subject>.test.ts`

**Functions:**
- `camelCase` for all functions and variables
- Handler functions prefixed with `handle`: `handleRulesAdd`, `handleMemberJoin`, `handleVerifyButton`
- Registration functions prefixed with `register`: `registerRulesModule`, `registerMusicModule`, `registerOnboardingModule`
- Boolean-returning helpers use verb phrases: `isAdmin()`, `isEmpty()`

**Types and Interfaces:**
- `PascalCase`: `Song`, `SongQueue`, `BotConfig`, `BotEnv`, `RulesStore`
- Exported types derived from Zod schemas using `z.infer<typeof schema>`:
  ```typescript
  export type BotConfig = z.infer<typeof configFileSchema>
  export type BotEnv = z.infer<typeof envSchema>
  ```

**Constants:**
- `SCREAMING_SNAKE_CASE` for module-level constants: `MAX_QUEUE_SIZE`, `YTDLP_TIMEOUT_MS`

**Log prefixes:**
- Bracket-prefixed module tags on every `console.log` / `console.error`: `[bot]`, `[rules]`, `[music/play]`, `[onboarding]`, `[process]`, `[deploy]`

---

## Import Organization

**Order convention (observed across all files):**
1. Node built-ins (`node:fs`, `node:path`, `node:os`)
2. External packages (`discord.js`, `@discordjs/voice`, `zod`, `write-file-atomic`)
3. Internal modules (relative paths with `.ts` extension)

**Type imports are separated from value imports when both are needed:**
```typescript
import type { ChatInputCommandInteraction, GuildMember } from 'discord.js'
import { EmbedBuilder } from 'discord.js'
```

**No path aliases** — all internal imports use relative paths.

---

## Module Design

**Each feature module lives in `src/modules/<name>/` with a fixed structure:**
- `index.ts` — exports `register<Name>Module(client: Client): void` and the `SlashCommandBuilder` definitions
- `commands.ts` — exports individual `handle*` async functions per interaction
- `storage.ts` — module-specific read/write wrappers over the shared `json-store`

**Module registration pattern (`src/modules/rules/index.ts`):**
```typescript
export function registerRulesModule(client: Client): void {
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'rules') return
    const sub = interaction.options.getSubcommand()
    const handlers: Record<string, (i: ChatInputCommandInteraction) => Promise<void>> = {
      add: handleRulesAdd,
      list: handleRulesList,
      // ...
    }
    try {
      await handlers[sub]?.(interaction)
    } catch (err) { /* ... */ }
  })
}
```

**Command handler signature:**
All handlers follow: `async function handle*(interaction: ChatInputCommandInteraction): Promise<void>`

**Per-guild state** in the music module is stored in module-level `Map<string, T>` keyed by `guildId`, not in a class.

---

## Error Handling

**Consistent try/catch at the module registration boundary.** Handlers themselves do not catch — the `register*` function wraps the dispatcher in a single try/catch:
```typescript
try {
  await handlers[sub]?.(interaction)
} catch (err) {
  console.error('[rules]', err)
  const msg = 'Something went wrong. Please try again.'
  if (interaction.deferred) await interaction.editReply(msg)
  else if (!interaction.replied) await interaction.reply({ content: msg, ephemeral: true })
}
```

**Onboarding uses `.catch()` instead of try/catch** for the `GuildMemberAdd` event (non-awaitable event callback):
```typescript
client.on(Events.GuildMemberAdd, (member) => {
  handleMemberJoin(member).catch((err: unknown) => {
    console.error('[onboarding] guildMemberAdd error:', err)
  })
})
```

**Error boundary messages are user-facing and ephemeral** — "Something went wrong. Please try again." is the standard fallback string, sent as `ephemeral: true`.

**`void` is used to explicitly discard Promises** that are intentionally not awaited (satisfies `no-floating-promises`):
```typescript
void drainWriteQueue().then(() => process.exit(0))
void playNext(guildId, player, queue!)
```

**Process-level handlers in `src/index.ts`:**
- `unhandledRejection` — logs and continues
- `uncaughtException` — logs and calls `process.exit(1)`
- `SIGTERM` — graceful shutdown: destroys client, drains write queue, exits 0

---

## Validation

**Zod is used for all external input validation** (env vars and `config.json`):
```typescript
const envSchema = z.object({
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN is required'),
  // ...
})
export function loadEnv(): BotEnv {
  const result = envSchema.safeParse(process.env)
  if (!result.success) {
    console.error('Missing required env vars:', result.error.flatten().fieldErrors)
    process.exit(1)
  }
  return result.data
}
```

**Config file failures throw** (not `process.exit`) so calling code can catch them:
```typescript
if (!result.success) {
  throw new Error(`Invalid config.json: ${JSON.stringify(result.error.flatten().fieldErrors)}`)
}
```

---

## Comments

**Inline comments explain non-obvious decisions**, not what code does:
```typescript
// Per-file write queue — prevents concurrent writes from corrupting JSON
const writeQueues = new Map<string, Promise<void>>()

// Swallow errors from the queue entry itself; callers handle thrown errors
writeQueues.set(filename, next.catch(() => undefined))
```

**JSDoc is not used** — no `/** */` blocks anywhere in source.

**Intent comments on Discord client intents** (`src/client.ts`):
```typescript
GatewayIntentBits.GuildMembers,   // Required for guildMemberAdd (privileged)
GatewayIntentBits.MessageContent, // Required for reading message content (privileged)
```

---

## Return Values and Null Handling

- Functions that can return nothing use `null` (never `undefined`) where a missing value must be signaled: `dequeue(): Song | null`, `peek(): Song | null`
- `noUncheckedIndexedAccess` forces explicit null coalescing on all Map/array access:
  ```typescript
  return store[guildId] ?? []
  const memberId = parts[1] ?? interaction.user.id
  const existing = writeQueues.get(filename) ?? Promise.resolve()
  ```
- Non-null assertions (`!`) are used sparingly and only where TypeScript cannot infer the invariant: `interaction.guildId!`, `queue!`

---

## Gaps and Inconsistencies

- **No Prettier config** — formatting relies on developer discipline. Two files in `tests/` use slightly different whitespace around object literals.
- **`mockMessage.ts` is unused** — `tests/helpers/mockMessage.ts` is defined but imported nowhere.
- **`CLIENT_ID` env var is not set in `tests/setup.ts`** — only `BOT_TOKEN` and `GUILD_ID` are provided; `CLIENT_ID` is silently absent (only needed by `deploy-commands.ts` which is excluded from tests).
- **No barrel `index.ts` for `tests/helpers/`** — each test file imports helpers individually by full path.

---

*Convention analysis: 2026-04-07*
