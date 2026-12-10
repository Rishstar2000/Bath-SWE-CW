import { expect, test } from '@playwright/test';
import { newStudent, signIn } from './helpers.js';

let student;
test.beforeEach(async ({ request }) => {
  student = await newStudent(request);
});
test.afterEach(async () => {
  await student.remove();
});

test('D4: planning a week takes under 10 seconds from the tap', async ({ page }) => {
  await signIn(page, student);
  await page.goto('/plan');
  const button = page.getByRole('button', { name: 'Plan my week' });
  await expect(button).toBeVisible({ timeout: 30_000 });
  const started = Date.now();
  await button.click();
  await expect(page.getByText(/Planned in \d+\.\d s/)).toBeVisible({ timeout: 10_000 });
  const ms = Date.now() - started;
  console.log(`Plan shown ${ms} ms after the tap`);
  expect(ms).toBeLessThan(10_000);
});

test('D5: the plan and shopping list still open with no connection', async ({ page, context }) => {
  await signIn(page, student);
  // Online once: make a plan and open the list, so both are saved on the phone.
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Plan my week' }).click();
  await expect(page.getByText(/Planned in/)).toBeVisible({ timeout: 30_000 });
  await page.goto('/list');
  await expect(page.getByText('Price at each shop')).toBeVisible({ timeout: 30_000 });
  await page.goto('/plan');
  await page.waitForTimeout(1500); // let the service worker finish caching the shell

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/You're offline/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Planned in/)).toBeVisible();
  await page.goto('/list').catch(() => {}); // a navigation offline is served by the service worker
  await expect(page.getByText('Price at each shop')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/You're offline/)).toBeVisible();
  await context.setOffline(false);
});

test('AT-01D: an over-budget plan shows the total, a warning and advice', async ({ page, request }) => {
  const tight = await newStudent(request, { weeklyBudgetPence: 500 });
  try {
    await signIn(page, tight);
    await page.goto('/plan');
    await page.getByRole('button', { name: 'Plan my week' }).click();
    await expect(page.getByText(/more than the £5\.00 you have left/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Add food you already have to the pantry, or raise your budget/)).toBeVisible();
  } finally {
    await tight.remove();
  }
});

test('AT-02A: the List screen shows each shop total, marked estimated, with the price source and date', async ({ page }) => {
  await signIn(page, student);
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Plan my week' }).click();
  await expect(page.getByText(/Planned in/)).toBeVisible({ timeout: 30_000 });
  await page.goto('/list');
  await expect(page.getByText('Price at each shop')).toBeVisible({ timeout: 30_000 });
  // Sample prices: each chain total is labelled "estimated", and the note gives the source and its date.
  await expect(page.getByText('estimated', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/estimate from Scran's sample price list, last updated \d/)).toBeVisible();
});
