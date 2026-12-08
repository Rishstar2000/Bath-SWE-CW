import { expect, test } from '@playwright/test';

// A fresh account per run, made through the API and deleted at the end.
async function newStudent(request) {
  const email = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await request.post('/api/auth/signup', { data: { name: 'Robin', email, password: 'correct-horse-battery' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  await request.put('/api/profile', { data: { weeklyBudgetPence: 4000 }, headers: { Authorization: `Bearer ${token}` } });
  return { token, user };
}

async function signIn(page, { token, user }) {
  await page.addInitScript(([t, u]) => {
    localStorage.setItem('scran.token', t);
    localStorage.setItem('scran.user', u);
  }, [token, JSON.stringify(user)]);
}

let student;
test.beforeEach(async ({ request }) => {
  student = await newStudent(request);
});
test.afterEach(async ({ request }) => {
  await request.delete('/api/profile', { headers: { Authorization: `Bearer ${student.token}` } });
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
