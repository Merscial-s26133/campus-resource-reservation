import { defineConfig } from 'vitest/config';

// Runs against a real Supabase project. Requires the variables listed in
// src/tests/integration/env.ts. Never point it at production data you care about.
export default defineConfig({
  test: {
    include: ['src/tests/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
