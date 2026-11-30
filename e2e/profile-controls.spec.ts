import { test, expect } from '@playwright/test';

for (const theme of ['light', 'dark']) test(`profile field labels match their cards in ${theme}`, async ({ page }) => {
  const user = { id: 'admin', name: 'Test Yönetici', email: 'admin@example.test', role: 'ADMIN', phone: '05301234567', hasPassword: true };
  await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const data = path === '/auth/refresh' ? { accessToken: 'test', user } : path === '/profile' ? user : path === '/auth/security' ? { enabled: false } : [];
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/admin/profile');
  await expect(page.getByRole('textbox', { name: 'Ad Soyad', exact: true })).toHaveValue(user.name);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const card of await page.locator('.profile-info-card, .profile-security').all()) {
      const surface = await card.evaluate(el => getComputedStyle(el).backgroundColor);
      for (const label of await card.locator('.field-label').all()) await expect(label).toHaveCSS('background-color', surface);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.local/profile-labels-${theme}-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Şifreyi Göster', exact: true }).first().click();
  await expect(page.locator('input[name="currentPassword"]')).toHaveAttribute('type', 'text');
});
