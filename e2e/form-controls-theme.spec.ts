import { test, expect } from '@playwright/test';

test('public form field labels and attachment button match their surfaces', async ({ page }) => {
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/security')) return route.fulfill({ json: { success: true, data: { enabled: false, siteKey: null } } });
    if (path.endsWith('/public/form/settings')) return route.fulfill({ json: { success: true, data: { enabled: true, title: 'Destek Talebi', requirePhone: false, requireCompany: false, requireSubject: true, requireMessage: true } } });
    if (path.endsWith('/public/form/conversation')) return route.fulfill({ json: { success: true, data: { number: 123, subject: 'Form kontrolü', status: 'Açık', closed: false, messages: [], hasMore: false, direction: 'latest' } } });
    return route.fulfill({ status: 401, json: { success: false } });
  });
  for (const theme of ['light', 'dark']) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/form/destek');
      await expect(page.getByRole('heading', { name: 'Destek Talebi', exact: true })).toBeVisible();
      await page.evaluate(value => { localStorage.setItem('helpdesk-theme', value); document.documentElement.dataset.theme = value; }, theme);
      const surfaces = await page.locator('.public-form-card').evaluate(card => ({ card: getComputedStyle(card).backgroundColor, labels: [...card.querySelectorAll('.field-label')].map(label => getComputedStyle(label).backgroundColor) }));
      expect(surfaces.labels.length).toBeGreaterThan(5);
      for (const color of surfaces.labels) expect(color, `${theme} ${width}: label must match card`).toBe(surfaces.card);
      await page.goto('/form/talep#' + 'b'.repeat(64));
      const attachment = page.locator('.form-thread-attach');
      await expect(attachment).toBeVisible();
      const colors = await attachment.evaluate(element => ({ background: getComputedStyle(element).backgroundColor, color: getComputedStyle(element).color, icon: getComputedStyle(element.querySelector('svg')!).color, expected: getComputedStyle(element).getPropertyValue('--surface').trim() }));
      expect(colors.icon).toBe(colors.color);
      expect(colors.color).not.toBe(colors.background);
      if (theme === 'dark') expect(colors.background).not.toBe('rgb(229, 237, 243)');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});
