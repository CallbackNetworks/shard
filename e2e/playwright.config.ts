import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  // Suppresses the first-visit tour, whose scrim otherwise intercepts every click
  // (ADR-0148 → ADR-0151). See the file for what this stops covering.
  globalSetup: './global-setup.ts',
  // The guide-shot capture lives in this directory but is not a check: it writes
  // PNGs into the working tree and needs seeded data to produce anything worth
  // looking at (ADR-0148). Opted in by `scripts/screenshots.sh`, which sets
  // GUIDE_SHOTS — excluded here rather than moved elsewhere so it keeps this
  // project's baseURL, its browser pin and the `open()` readiness rules the other
  // specs learned the hard way.
  testIgnore: process.env.GUIDE_SHOTS ? [] : ['**/guide-shots.spec.ts'],
  timeout: 60000,
  // The runner shares its host with everything else on it, and the scene pages draw in
  // software there. At the default five seconds a busy host failed a deploy whose pages
  // were fine, only late.
  expect: { timeout: 15000 },
  retries: 1,
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:5173',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
})
