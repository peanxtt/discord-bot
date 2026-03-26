import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import writeFileAtomic from 'write-file-atomic'
import { join, dirname } from 'node:path'

function getDataDir(): string {
  return process.env['DATA_DIR'] ?? join(process.cwd(), 'data')
}

// Per-file write queue — prevents concurrent writes from corrupting JSON
const writeQueues = new Map<string, Promise<void>>()

export function readJson<T>(filename: string, fallback: T): T {
  const filePath = join(getDataDir(), filename)
  if (!existsSync(filePath)) return fallback
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as T
  } catch {
    return fallback
  }
}

export function writeJson<T>(filename: string, data: T): Promise<void> {
  const filePath = join(getDataDir(), filename)
  mkdirSync(dirname(filePath), { recursive: true })

  const existing = writeQueues.get(filename) ?? Promise.resolve()
  const next = existing.then(async () => {
    await writeFileAtomic(filePath, JSON.stringify(data, null, 2))
  })
  // Swallow errors from the queue entry itself; callers handle thrown errors
  writeQueues.set(filename, next.catch(() => undefined))
  return next
}

/** Drain all pending write-queue entries — call before process.exit on SIGTERM. */
export async function drainWriteQueue(): Promise<void> {
  await Promise.allSettled([...writeQueues.values()])
}
