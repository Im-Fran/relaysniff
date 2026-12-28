import { defineConfig } from 'vitest/config'

// Without the app plugins: tests do not need the Workers environment.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } })
