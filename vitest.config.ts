import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      thresholds: { lines: 80, functions: 80, branches: 75 },
      exclude: ['tests/**', 'src/deploy-commands.ts', 'src/index.ts'],
    },
  },
})
