import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a deployed (or locally running) web app.
 *   E2E_BASE_URL              web app URL, e.g. https://campus-reservation-web.onrender.com
 *   SUPABASE_URL              used by global setup to create test accounts and resources
 *   SUPABASE_SERVICE_ROLE_KEY (read from the environment only, never committed)
 *   E2E_CHANNEL               optional: "chrome" or "msedge" to use an installed browser
 */
export default defineConfig({
  testDir: './tests',
  // Journeys share seeded data and the deployed free-tier servers: run them one by one.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // The first request after a quiet period wakes the Render free tier.
    navigationTimeout: 90_000,
    actionTimeout: 30_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {}) },
    },
  ],
});
