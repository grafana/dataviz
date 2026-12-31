import { defineConfig } from '@playwright/test';

const port = 4177;
const baseURL = `http://127.0.0.1:${port}/dataviz/playground/`;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL,
    viewport: { width: 1280, height: 900 },
    timezoneId: 'UTC',
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  webServer: {
    stdout: 'pipe',
    command: 'node unpack.ts && node --test panel-specs.test.ts && node src/pages.ts && node src/server.ts --pages',
    env: { PORT: String(port), PROFILES_DIR: 'e2e/profiles' },
    url: baseURL,
    timeout: 120_000,
  },
});
