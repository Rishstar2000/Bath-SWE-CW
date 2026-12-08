// Browser tests for what only shows up in a real browser:
// D4 (a plan in under 10 seconds), D5 (offline), scanning with the self-hosted readers on Android
// Chrome and iPhone Safari (WebKit), the iPhone "add to Home Screen" path, and how fast the app opens.
//   BASE_URL=http://localhost:4000 npx playwright test     (default: the live site)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 120_000,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: process.env.BASE_URL || 'https://scran-two.vercel.app', serviceWorkers: 'allow' },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] }, testMatch: /scanning|install|speed/ },
  ],
});
