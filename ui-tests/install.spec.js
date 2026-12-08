// iPhone: web push needs Scran on the Home Screen (iOS 16.4+), so the app says how to add it.
import { expect, test } from '@playwright/test';
import { newStudent, signIn } from './helpers.js';

test('iPhone Safari explains how to add Scran to the Home Screen', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'iphone', 'iPhone only');
  const student = await newStudent(request);
  await signIn(page, student);
  await page.goto('/');
  await expect(page.getByText('Add Scran to your Home Screen')).toBeVisible({ timeout: 30_000 });
  await page.goto('/alerts');
  await expect(page.getByText(/only send alerts once it is on your Home Screen/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Add to Home Screen/).first()).toBeVisible();
  // Dismissing the card keeps it away.
  await page.goto('/');
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.reload();
  await expect(page.getByText(/Money left|left this week|Today/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Add Scran to your Home Screen')).toHaveCount(0);
  await student.remove();
});

test('the app is installable: manifest, icons and service worker are served', async ({ request }) => {
  const manifest = await (await request.get('/manifest.json')).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get('/sw.js')).ok()).toBe(true);
  expect((await request.get('/apple-touch-icon.png')).ok()).toBe(true);
});
