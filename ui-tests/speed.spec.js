// The app should open quickly: the scanners must not load until someone scans.
import { expect, test } from '@playwright/test';

test('the login screen opens fast and fetches no scanner files', async ({ page, context }, info) => {
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  // On Chromium, also try a mid-range mobile connection (about 10 Mbit/s, 40 ms).
  if (info.project.name === 'android') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8 });
  }
  const t = Date.now();
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Log in/ }).first()).toBeVisible({ timeout: 20_000 });
  const ms = Date.now() - t;
  // Bytes actually transferred (compressed), where the browser reports it (Chromium does; WebKit gives 0).
  const bytes = await page.evaluate(() => [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')].reduce((s, e) => s + (e.transferSize || 0), 0));
  console.log(`[${info.project.name}] login usable after ${ms} ms, ${(bytes / 1024).toFixed(0)} KB over the wire (compressed)`);
  expect(urls.filter((u) => u.includes('/vendor/'))).toEqual([]);
  expect(ms).toBeLessThan(6_000);
});
