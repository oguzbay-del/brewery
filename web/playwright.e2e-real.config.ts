// Browser end-to-end suite on compose with the real API (T3.27). Run it with `make e2e-web`
// from the repository root. It has no API stubs, so it is apart from `playwright.config.ts`.
import { defineConfig } from '@playwright/test';

const chromiumExecutablePath = process.env['PW_CHROMIUM_PATH'] ?? '/opt/pw-browsers/chromium';
// Fixed: compose sets `WEB_BASE_URL` to this address (e-mail link and `Origin` check).
const baseURL = 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e-real',
  outputDir: './test-results/e2e-real',
  reporter: 'list',
  // One long flow on one shared stack.
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { executablePath: chromiumExecutablePath },
    locale: 'en-US',
    timezoneId: 'America/New_York',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node e2e-real/gateway.mjs',
    url: `${baseURL}/v1/version`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
