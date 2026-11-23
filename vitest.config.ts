import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Each DB fixture has its own native writer; bounded parallelism avoids startup timeouts.
    maxWorkers: 2,
    include: ['apps/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
  },
})
