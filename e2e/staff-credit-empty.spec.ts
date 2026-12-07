import { test, expect } from '@playwright/test';

test('empty staff credit report fits narrow screens in both themes', async ({ page }) => {
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/refresh') return route.fulfill({ json: { data: { accessToken: 'test', user: { id: 'admin', role: 'ADMIN', name: 'Test Yönetici' } } } });
    if (path === '/reports/credit-usage') return route.fulfill({ json: { data: [], totalCredits: 0, staff: [], pagination: { page: 1, total: 0, totalPages: 1 } } });
    if (path === '/reports') return route.fulfill({ json: { data: { period: { from: '2026-12-01', to: '2026-12-07' }, total: 0, statuses: {}, priorities: {}, daily: [], firstResponseMinutes: null, resolutionMinutes: null, staff: [], departments: [] } } });
    return route.fulfill({ json: { success: true, data: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 1 } } });
  });
  for (const theme of ['light', 'dark']) {
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/admin/reports');
      await page.evaluate(value => { localStorage.setItem('helpdesk-theme', value); document.documentElement.dataset.theme = value; }, theme);
      const panel = page.locator('.report-credit-usage');
      await expect(panel.getByText('Arama ve filtrelere uygun kredi kullanımı bulunmuyor.', { exact: true })).toBeVisible();
      const sizes = await panel.evaluate(element => ({ client: element.clientWidth, scroll: element.scrollWidth, children: [...element.querySelectorAll('*')].filter(child => child.scrollWidth > child.clientWidth + 1).map(child => ({ className: child.className, tag: child.tagName, client: child.clientWidth, scroll: child.scrollWidth })) }));
      expect(sizes.scroll, `${theme}, ${width}px: ${JSON.stringify(sizes)}`).toBeLessThanOrEqual(sizes.client + 1);
      const bounds = await panel.boundingBox();
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
    }
  }
});
