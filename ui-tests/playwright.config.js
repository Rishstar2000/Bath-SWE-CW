// Browser tests for the two drivers that only show up in a real browser:
// D4 (a plan in under 10 seconds, as the student sees it) and D5 (the plan and list open offline).
//   BASE_URL=http://localhost:8081 npx playwright test     (default: the live site)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'https://scran-two.vercel.app',
    ...devices['Pixel 7'],
    serviceWorkers: 'allow',
  },
});
