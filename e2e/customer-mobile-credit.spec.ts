import { test, expect, type Page } from '@playwright/test';

const customer = { id: 'customer', role: 'CUSTOMER', name: 'Mobil Müşteri', email: 'customer@example.test', phone: '05301234567' };
const department = { id: 'department', name: 'Genel Destek', isActive: true };
const ticket = { id: 'ticket', number: 50, subject: 'Mobil ekranlarda destek talebi', channel: 'FORM', status: 'OPEN', priority: 'NORMAL', customer, customerId: customer.id, department, createdAt: '2026-11-25T10:00:00Z', tags: [] };
const order = { id: 'order', number: 36, kind: 'TOP_UP', name: 'Ek kredi', credits: 14, total: '21000.00', currency: 'TRY', status: 'PENDING', createdAt: ticket.createdAt };

async function mockPortal(page: Page) {
  const selections: unknown[] = [];
  const purchases: any[] = [];
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    let data: any = [];
    const settings = { enabled: true, currency: 'TRY', unitPrice: '1500.00', minCredits: 1, maxCredits: 10000, validityDays: 365 };
    if (path === '/auth/refresh') data = { accessToken: 'test', user: customer };
    if (path === '/auth/security') data = { enabled: false };
    if (path === '/public/license') data = { enabled: false, valid: true, status: 'DISABLED' };
    if (path === '/staff-presence') data = { staff: [], idleMinutes: 15 };
    if (path === '/profile') data = { ...customer, hasPassword: true };
    if (path === '/dashboard') data = { total: 1, conversationsToday: 1, statuses: { OPEN: 1 } };
    if (path === '/departments') data = [department];
    if (path === '/conversations') data = [ticket];
    if (path === '/conversations/ticket') data = ticket;
    if (path === '/conversations/ticket/messages') data = [{ id: 'message', type: 'CUSTOMER_MESSAGE', body: 'Mobil mesaj. ' + 'UzunMesaj'.repeat(25), author: customer, createdAt: ticket.createdAt, attachments: [] }];
    if (path === '/customers/customer/agreements') data = { customer, parent: null, children: [], agreements: [], charges: [], availableCredits: 11 };
    if (path === '/my/credit-store') data = { settings, owner: customer, paymentAvailable: true, provider: 'akbank', plans: [{ id: 'plan', name: 'Destek paketi', description: 'Dönemlik destek kredisi', periodMonths: 1, credits: 100, price: '150000.00', currency: 'TRY', active: true }] };
    if (path === '/my/credit-store/quote') {
      const selection = route.request().postDataJSON();
      selections.push(selection);
      data = { ...order, owner: customer, credits: selection.credits, total: String(selection.credits * 1500), validityDays: 365, quoteKey: 'quote' };
    }
    if (path === '/my/credit-store/orders') {
      if (route.request().method() === 'POST') {
        purchases.push(route.request().postDataJSON());
        data = order;
      } else data = [order];
    }
    if (path === '/my/credit-store/subscriptions') data = [{ id: 'subscription', name: 'Destek paketi', amount: '150000.00', currency: 'TRY', credits: 100, periodMonths: 1, status: 'ACTIVE', autoRenew: false, currentEndsOn: '2026-12-25', customer }];
    if (path.endsWith('/checkout')) data = { ...order, provider: 'akbank', paymentAvailable: true, customer };
    return route.fulfill({ json: { success: true, data, pagination: { page: 1, limit: 20, total: Array.isArray(data) ? data.length : 1, totalPages: 1 } } });
  });
  return { selections, purchases };
}

async function fits(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const theme of ['light', 'dark']) {
  test(`customer credit purchase and portal fit phones in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    const { selections, purchases } = await mockPortal(page);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/customer/agreements?view=store');
      const credits = page.getByRole('textbox', { name: 'Satın alınacak kredi sayısı', exact: true });
      await expect(credits).toBeVisible();
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toContainText('0,00');
      await expect(page.getByRole('textbox', { name: 'Kredi için ödenecek tutar' })).toHaveCount(0);
      await credits.fill('14');
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toContainText('21.000,00');
      await page.getByRole('button', { name: 'Özeti Gör', exact: true }).click();
      await expect(page.locator('.credit-quote')).toContainText('21.000,00');
      expect(selections.at(-1)).toEqual({ credits: 14 });
      await fits(page);
      if (width === 390) await page.screenshot({ path: `.local/customer-credit-${theme}.png`, fullPage: true });
      await credits.fill('15');
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toContainText('22.500,00');
      await expect(page.locator('.credit-quote')).toHaveCount(0);
      await page.getByRole('button', { name: 'Özeti Gör', exact: true }).click();
      await expect(page.locator('.credit-quote')).toContainText('22.500,00');
      await page.getByRole('button', { name: 'Sipariş Oluştur', exact: true }).click();
      await expect(page).toHaveURL(/view=checkout&orderId=order/);
      expect(purchases.at(-1).selection).toEqual({ credits: 15 });
      await expect(page.locator('.credit-checkout')).toBeVisible();
      await fits(page);
      if (width === 390) await page.screenshot({ path: `.local/customer-checkout-${theme}.png`, fullPage: true });
      await page.getByRole('tab', { name: 'Havale / EFT ile Öde', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Havale / EFT Bildirimi Gönder', exact: true })).toBeVisible();
      await fits(page);
      for (const view of ['', 'orders', 'subscriptions', 'history']) {
        await page.goto(`/customer/agreements?view=${view}`);
        await expect(page.locator('main h1')).toBeVisible();
        await expect(page.locator('.credit-workspace-tabs')).toBeVisible();
        await fits(page);
      }
      await page.goto('/customer/agreements?view=store');
      await page.getByRole('button', { name: 'Abonelikler', exact: true }).click();
      await expect(page.locator('.credit-plan-card')).toBeVisible();
      await fits(page);
      if (width > 390) continue;
      for (const path of ['dashboard', 'tickets', 'tickets/new', 'tickets/ticket', 'profile', 'notifications']) {
        await page.goto(`/customer/${path}`);
        await expect(page.locator('main')).toBeVisible();
        await fits(page);
        if (path === 'dashboard') {
          const menu = page.getByRole('button', { name: 'Çalışma Alanı Menüsünü Aç', exact: true });
          await menu.click();
          await expect(page.getByRole('dialog', { name: 'Çalışma Alanı', exact: true })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(menu).toBeFocused();
        }
        if (path === 'tickets/new') {
          await expect(page.locator('input[name=subject]')).toBeVisible();
          const form = page.locator('.customer-new-ticket-form');
          const surface = await form.evaluate(el => getComputedStyle(el).backgroundColor);
          for (const label of await form.locator('.field-label, .styled-dropdown-label').all()) await expect(label).toHaveCSS('background-color', surface);
        }
        if (path === 'tickets/ticket') {
          await expect(page.getByRole('textbox', { name: 'Yanıtınız', exact: true })).toBeVisible();
          const send = page.getByRole('button', { name: 'Gönder', exact: true });
          await expect(send).toHaveCSS('font-size', '0px');
          expect((await send.boundingBox())!.width).toBeGreaterThanOrEqual(44);
          await page.getByRole('textbox', { name: 'Yanıtınız', exact: true }).fill('Mobil yanıt taslağı');
          await expect(send).toBeEnabled();
        }
        if (width === 390) await page.screenshot({ path: `.local/customer-mobile-${path.replaceAll('/', '-')}-${theme}.png`, fullPage: true });
      }
    }
    expect(errors).toEqual([]);
  });
}
