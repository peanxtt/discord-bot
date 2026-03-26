import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let tempDir: string = ''

export function initTestStorage(): void {
  tempDir = mkdtempSync(join(tmpdir(), 'discord-bot-test-'))
  process.env['DATA_DIR'] = tempDir
}

export function resetStorage(): void {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
  }
  initTestStorage()
}

export function getTestDataDir(): string {
  return tempDir
}
