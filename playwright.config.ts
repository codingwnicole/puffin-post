import { defineConfig, devices } from '@playwright/test'

// UI_TEST_DIST=dist/client serves the built app from disk with mocked APIs (ui-wheel-polish.spec.ts only),
// for locked-down machines that can't run the dev server: npm run build, then
// UI_TEST_DIST=dist/client npx playwright test ui-wheel-polish
const offline = !!process.env.UI_TEST_DIST

// The dev server loads whatever config WRANGLER_CONFIG names (vite.config.ts). The production config
// binds the live D1 and R2 remotely, so a shell left with it set from a deploy would point the tests
// at live data. Refuse to start instead; clear it with `Remove-Item Env:WRANGLER_CONFIG` (PowerShell)
// or `unset WRANGLER_CONFIG`, or open a new terminal.
if (process.env.WRANGLER_CONFIG?.trim()) {
  throw new Error(`Browser tests refuse to run while WRANGLER_CONFIG is set (${process.env.WRANGLER_CONFIG}). It points the dev server at that config, and the production one uses live data. Clear it (PowerShell: Remove-Item Env:WRANGLER_CONFIG) or open a new terminal, then run the tests again.`)
}

export default defineConfig({
  testDir: './tests/e2e',
  // Offline runs mock every API, so they need no users.
  globalSetup: offline ? undefined : './tests/e2e/global-setup.ts',
  use: { baseURL: 'http://127.0.0.1:5173', serviceWorkers: offline ? 'block' : 'allow' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: offline ? undefined : {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
})
