import type { PluginOptions } from '@grafana/plugin-e2e';
import { defineConfig, devices } from '@playwright/test';
import { dirname } from 'node:path';

const pluginE2eAuth = `${dirname(require.resolve('@grafana/plugin-e2e'))}/auth`;

// Specs of panels that only the app has. The other specs test the standalone relations panel.
// Playwright tests the full path, so the pattern reads only the file name.
const FULL_STACK_SPECS = /[\\/](cartesian|heatmap|hierarchy|stat)-[^\\/]*\.spec\.ts$/;

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// require('dotenv').config();

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig<PluginOptions>({
  workers: 1,
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 1 : 0,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`.
     * Defaults to the standalone relations stack (`pnpm run build:standalone relations && pnpm run server:standalone relations`, port 4001), the same stack CI uses.
     * GRAFANA_PORT picks another local stack, like the server scripts. GRAFANA_URL overrides both.
     * Use 127.0.0.1 (not localhost): Docker publishes the port on IPv4 only, but
     * Node resolves `localhost` to IPv6 (::1) first, causing ECONNREFUSED. */
    baseURL: process.env.GRAFANA_URL || `http://127.0.0.1:${process.env.GRAFANA_PORT || 4001}`,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: process.env.CI ? 'on-first-retry' : 'on',
  },

  /* Configure projects for major browsers */
  projects: [
    // 1. Login to Grafana and store the cookie on disk for use in other tests.
    {
      name: 'auth',
      testDir: pluginE2eAuth,
      testMatch: [/.*\.js/],
    },
    // 2. Run tests in Google Chrome. Every test will start authenticated as admin user.
    // One project for each Grafana stack, because the relations stack has only the relations panel.
    // `pnpm run e2e` runs `relations` against `pnpm run build:standalone relations && pnpm run server:standalone relations`. `pnpm run e2e:full` runs `full`
    // against `pnpm run server`. CI runs the two (plugin-ci.json `e2e`).
    {
      name: 'relations',
      testIgnore: FULL_STACK_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/admin.json',
      },
      dependencies: ['auth'],
    },
    {
      name: 'full',
      testMatch: FULL_STACK_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/admin.json',
      },
      dependencies: ['auth'],
    },
    // Not a test of behavior: `pnpm run e2e:profile` records profiles against `pnpm run server:lgtm`.
    // In CI, only chart-profiles.yml runs it.
    {
      name: 'profile',
      testDir: './tests-profile',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/admin.json',
        // A trace adds its own work to the profiles.
        trace: 'off',
      },
      dependencies: ['auth'],
    },
  ],
});
