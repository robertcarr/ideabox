/**
 * Browser tests for what jsdom cannot check: real pointer dragging on the desk.
 * They run against the dev server in local-storage mode (no sign-in, no backend).
 *   npm run e2e
 * Uses Playwright's Chromium, or a system one via CHROMIUM_PATH (e.g. /usr/bin/chromium).
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 }, launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
    },
  ],
  webServer: {
    // Empty API settings: the app keeps its data in the browser, as in local development.
    command: `npx vite --port ${PORT} --strictPort`,
    env: { VITE_API_URL: '', VITE_USER_POOL_ID: '', VITE_USER_POOL_CLIENT_ID: '', VITE_AUTH_DOMAIN: '' },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
