import { expect } from '@playwright/test';

// A fresh account per test, made through the API; delete it with the returned function.
export async function newStudent(request, profile = { weeklyBudgetPence: 4000 }) {
  const email = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await request.post('/api/auth/signup', { data: { name: 'Robin', email, password: 'correct-horse-battery' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  await request.put('/api/profile', { data: profile, headers });
  return { token, user, headers, remove: () => request.delete('/api/profile', { headers }) };
}

export async function signIn(page, { token, user }) {
  await page.addInitScript(([t, u]) => {
    localStorage.setItem('scran.token', t);
    localStorage.setItem('scran.user', u);
  }, [token, JSON.stringify(user)]);
}
