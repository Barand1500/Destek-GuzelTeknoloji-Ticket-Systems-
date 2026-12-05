import { test, expect, type Page } from '@playwright/test';

const customer = { id: 'customer', role: 'CUSTOMER', name: 'Mobil Müşteri', email: 'customer@example.test', phone: '05301234567' };
const department = { id: 'department', name: 'Genel Destek', isActive: true };
const ticket = { id: 'ticket', number: 50, subject: 'Mobil ekranlarda destek talebi', channel: 'FORM', status: 'OPEN', priority: 'NORMAL', customer, customerId: customer.id, department, createdAt: '2026-11-25T10:00:00Z', updatedAt: '2026-11-25T10:00:00Z', tags: [] };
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
    if (path === '/customers/customer/agreements') data = { customer, parent: null, children: [], agreements: [{ id: 'agreement', name: 'Aylık destek anlaşması', type: 'MONTHLY', startsOn: '2026-11-25', endsOn: '2026-12-24', credits: 100, usedCredits: 89, remainingCredits: 11, usable: true, state: 'ACTIVE', customer, customerId: customer.id, fee: '150000.00' }], charges: [], availableCredits: 11 };
    if (path === '/customers/customer/agreements/credit-history') data = [{ id: 'charge', credits: 5, createdAt: ticket.createdAt, agreement: { name: 'Aylık destek anlaşması' }, conversation: { ...ticket, customer } }];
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
      } else data = [order, { ...order, id: 'paid-order', number: 35, name: 'Ödenen destek paketi', status: 'PAID' }];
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
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toHaveValue(/.*0,00/);
      if (width === 1440) {
        const input = (await credits.boundingBox())!;
        const total = (await page.locator('.credit-topup-total').boundingBox())!;
        const field = (await page.locator('.credit-topup-fields > label:not(.credit-topup-total)').boundingBox())!;
        expect(total.width).toBeCloseTo(field.width, 0);
        expect(total.x).toBeGreaterThan(input.x + input.width);
        expect(Math.abs(total.y + total.height / 2 - input.y - input.height / 2)).toBeLessThan(4);
      }
      await expect(page.getByRole('textbox', { name: 'Kredi için ödenecek tutar' })).toHaveCount(0);
      await credits.fill('14');
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toHaveValue(/.*21.000,00/);
      await page.getByRole('button', { name: 'Özeti Gör', exact: true }).click();
      await expect(page.locator('.credit-quote')).toContainText('21.000,00');
      expect(selections.at(-1)).toEqual({ credits: 14 });
      await fits(page);
      if (width === 390) await page.screenshot({ path: `.local/customer-credit-${theme}.png`, fullPage: true });
      await credits.fill('15');
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toHaveValue(/.*22.500,00/);
      await expect(page.locator('.credit-quote')).toHaveCount(0);
      await page.getByRole('button', { name: 'Özeti Gör', exact: true }).click();
      await expect(page.locator('.credit-quote')).toHaveValue(/.*22.500,00/);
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
        if (width <= 390) {
          const tabs = await page.locator('.customer-agreements-page > .credit-workspace-tabs button').evaluateAll(items => items.map(item => item.getBoundingClientRect().y));
          expect(new Set(tabs).size).toBe(1);
          if (view === 'orders' || view === 'subscriptions') {
            const row = page.locator('.credit-orders tbody tr').first();
            await expect(row.locator('.customer-row-title')).toBeVisible();
            await expect(row.locator('.customer-row-amount')).toBeVisible();
            await expect(row.locator('.customer-row-status')).toBeVisible();
            await expect(row.locator('.customer-row-detail').first()).toBeHidden();
            if (view === 'subscriptions') await expect(row.getByRole('link', { name: 'Siparişler', exact: true })).toBeHidden();
            expect((await row.boundingBox())!.height).toBeLessThan(200);
            const toggle = row.getByRole('button', { name: /detayları/ });
            await toggle.focus();
            await page.keyboard.press('Space');
            await expect(toggle).toHaveAttribute('aria-expanded', 'true');
            await expect(row.locator('.customer-row-detail').first()).toBeVisible();
            if (view === 'subscriptions') {
              await expect(row.getByRole('link', { name: 'Siparişler', exact: true })).toHaveCount(0);
              await expect(row.locator('.customer-row-actions')).toHaveCount(0);
              await fits(page);
              if (width === 390) await row.screenshot({ path: `.local/customer-subscription-details-${theme}.png` });
            }
            await toggle.click();
            const filter = page.getByRole('button', { name: view === 'orders' ? 'Sipariş Filtreleri' : 'Abonelik Filtreleri', exact: true });
            await filter.click();
            await expect(page.locator('.credit-orders-filters .styled-dropdown').first()).toBeVisible();
            await filter.click();
            const scroll = await page.locator('.credit-orders-table-wrap, .credit-orders .credit-log-table-wrap').first().evaluate(el => el.scrollWidth - el.clientWidth);
            expect(scroll).toBeLessThanOrEqual(1);
            if (view === 'orders') {
              await expect(row.locator('.customer-row-actions')).toHaveCount(0);
              await expect(row.getByRole('link', { name: 'Ödemeye Geç', exact: true })).toHaveCount(0);
            }
          }
          if (!view) {
            await page.locator('.agreement-card > summary').click();
            await expect(page.locator('.agreement-card')).toHaveAttribute('open', '');
          }
          if (width === 390) await page.screenshot({ path: `.local/customer-mobile-${view || 'agreements'}-${theme}.png`, fullPage: true });
        } else if (width === 1440 && view === 'orders') {
          await expect(page.locator('.credit-orders-table thead')).toBeVisible();
          await expect(page.locator('.customer-row-toggle').first()).toBeHidden();
        }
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
          await expect(page.getByRole('textbox', { name: 'Genel Arama', exact: true })).toBeHidden();
          await page.getByRole('button', { name: 'Genel Aramayı Aç veya Kapat', exact: true }).click();
          await expect(page.getByRole('textbox', { name: 'Genel Arama', exact: true })).toBeFocused();
          await page.getByRole('button', { name: 'Genel Aramayı Aç veya Kapat', exact: true }).click();
          const menu = page.getByRole('button', { name: 'Çalışma Alanı Menüsünü Aç', exact: true });
          await menu.click();
          await expect(page.getByRole('dialog', { name: 'Çalışma Alanı', exact: true })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(menu).toBeFocused();
        }
        if (path === 'tickets') {
          await expect(page.getByRole('searchbox', { name: 'Taleplerde Ara', exact: true })).toBeVisible();
          await expect(page.getByRole('link', { name: '50 numaralı talebi aç', exact: true })).toBeVisible();
          await expect(page.locator('.inbox-ticket-row td[data-label="Durum"]')).toBeVisible();
          const row = page.locator('.inbox-ticket-row').first();
          const details = row.getByRole('button', { name: '50 numaralı talebin detayları', exact: true });
          const titleBefore = await row.locator('td[data-label="No"]').boundingBox();
          await expect(row.locator('td[data-label="Departman"]')).toBeHidden();
          await details.focus();
          await page.keyboard.press('Space');
          await expect(details).toHaveAttribute('aria-expanded', 'true');
          for (const label of ['Departman', 'Atanan', 'Açılış', 'Yanıt süresi', 'Son güncelleme', 'Kullanılan kredi']) await expect(row.locator(`td[data-label="${label}"]`)).toBeVisible();
          await expect(row.locator('td[data-label="Kanal"]')).toBeHidden();
          await expect(row.locator('td[data-label="Durum"] .management-pill')).toHaveText('Form');
          const assigned = (await row.locator('td[data-label="Atanan"]').boundingBox())!;
          const credit = (await row.locator('td[data-label="Kullanılan kredi"]').boundingBox())!;
          expect(Math.abs(assigned.y - credit.y)).toBeLessThan(1);
          if (width === 390) await page.screenshot({ path: `.local/customer-inbox-expanded-${theme}.png`, fullPage: true });
          const titleAfter = await row.locator('td[data-label="No"]').boundingBox();
          expect(titleAfter!.x).toBe(titleBefore!.x);
          expect(titleAfter!.y).toBe(titleBefore!.y);
          await fits(page);
          await details.click();
          await expect(row.locator('td[data-label="Departman"]')).toBeHidden();
          const filter = page.getByRole('button', { name: 'Talep Filtreleri', exact: true });
          await filter.click();
          await expect(page.getByRole('button', { name: 'Duruma Göre Filtrele', exact: true })).toBeVisible();
          await filter.click();
          expect(await page.locator('.inbox-table-scroll').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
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

for (const theme of ['light', 'dark']) test(`credit search width stays stable when filters toggle in ${theme}`, async ({ page }) => {
  await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
  await mockPortal(page);
  for (const width of [320, 390, 500, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['orders', 'subscriptions']) {
      await page.goto(`/customer/agreements?view=${view}`);
      const search = page.locator('.credit-orders-search');
      await expect(search).toBeVisible();
      if (width <= 500) {
        const filter = page.getByRole('button', { name: view === 'orders' ? 'Sipariş Filtreleri' : 'Abonelik Filtreleri', exact: true });
        const before = (await search.boundingBox())!;
        await filter.click();
        const after = (await search.boundingBox())!;
        expect(after.width).toBeCloseTo(before.width, 0);
        expect(after.x).toBeCloseTo(before.x, 0);
        const filterBox = (await filter.boundingBox())!;
        expect(after.y + after.height / 2).toBeCloseTo(filterBox.y + filterBox.height / 2, 0);
        await expect(page.locator('.credit-orders-filters .styled-dropdown').first()).toBeVisible();
        if (width === 390) await page.screenshot({ path: `.local/credit-search-${view}-${theme}.png`, fullPage: true });
        await filter.click();
        expect((await search.boundingBox())!.width).toBeCloseTo(before.width, 0);
      }
      await fits(page);
    }
  }
});

for (const theme of ['light', 'dark']) test(`expanded customer ticket filters align in ${theme}`, async ({ page }) => {
  await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
  await mockPortal(page);
  for (const width of [320, 390, 500]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/customer/tickets');
    const toggle = page.getByRole('button', { name: 'Talep Filtreleri', exact: true });
    const search = page.getByRole('searchbox', { name: 'Taleplerde Ara', exact: true });
    const before = (await search.boundingBox())!;
    await toggle.click();
    const after = (await search.boundingBox())!;
    expect(after.width).toBeCloseTo(before.width, 0);
    const toggleBox = (await toggle.boundingBox())!;
    expect(after.y + after.height / 2).toBeCloseTo(toggleBox.y + toggleBox.height / 2, 0);
    const count = (await page.getByRole('button', { name: 'Kayıt Sayısı', exact: true }).boundingBox())!;
    const status = (await page.getByRole('button', { name: 'Duruma Göre Filtrele', exact: true }).boundingBox())!;
    const priority = (await page.getByRole('button', { name: 'Önceliğe Göre Filtrele', exact: true }).boundingBox())!;
    expect(count.y).toBeCloseTo(status.y, 0);
    expect(count.height).toBeCloseTo(status.height, 0);
    expect(priority.y).toBeCloseTo(status.y, 0);
    expect(priority.height).toBeCloseTo(status.height, 0);
    expect(count.x + count.width).toBeLessThan(status.x);
    expect(status.x + status.width).toBeLessThan(priority.x);
    await fits(page);
    if (width === 390) await page.screenshot({ path: `.local/customer-expanded-filters-${theme}.png`, fullPage: true });
    await toggle.click();
    await expect(page.getByRole('button', { name: 'Duruma Göre Filtrele', exact: true })).toBeHidden();
    await expect(search).toBeVisible();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.getByRole('searchbox', { name: 'Taleplerde Ara', exact: true })).toBeVisible();
  expect((await page.locator('.customer-filter-search-row > .management-search').boundingBox())!.width).toBeCloseTo(380, 0);
  await expect(page.getByRole('button', { name: 'Duruma Göre Filtrele', exact: true })).toBeVisible();
  await fits(page);
});

for (const theme of ['light', 'dark']) test('customer headings stay compact and mobile credit sits beside the logo in '+theme, async ({ page }) => {
  await mockPortal(page);
  await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/customer/dashboard');
    const dashboard = page.locator('.dashboard-heading');
    await expect(dashboard).toBeVisible();
    if (width <= 640) {
      const greeting = (await dashboard.locator('h1').boundingBox())!;
      const action = (await dashboard.getByRole('link', { name:'Talepler', exact:true }).boundingBox())!;
      expect(action.x).toBeGreaterThanOrEqual(greeting.x + greeting.width);
      expect(Math.abs(action.y - greeting.y)).toBeLessThan(10);
    } else await expect(dashboard.getByRole('link', { name:'Talepleri Görüntüleyin', exact:true })).toBeVisible();
    await fits(page);
    await page.goto('/customer/agreements');
    await expect(page.locator('.customer-agreements-company')).toHaveCount(0);
    const credit = page.locator('.mobile-header-credit');
    if (width <= 640) {
      await expect(credit).toBeVisible();
      await expect(page.locator('.customer-agreements-actions')).toBeHidden();
      const logo = (await page.locator('.mobile-workspace-bar > strong').boundingBox())!;
      const balance = (await credit.boundingBox())!;
      expect(balance.x).toBeGreaterThan(logo.x + logo.width);
      expect(Math.abs(balance.y + balance.height / 2 - logo.y - logo.height / 2)).toBeLessThan(2);
    } else {
      await expect(credit).toBeHidden();
      await expect(page.locator('.customer-agreements-actions')).toBeVisible();
    }
    await fits(page);
    await page.goto('/customer/tickets');
    if (width <= 640) await expect(page.locator('.customer-tickets-heading p')).toBeHidden();
    else await expect(page.locator('.customer-tickets-heading p')).toBeVisible();
    if (width <= 640) {
      const heading = page.locator('.customer-tickets-heading');
      await expect(page.getByRole('button', { name: 'Önceki Sayfa', exact: true })).toHaveCSS('width', '32px');
      await expect(page.getByRole('button', { name: 'Sonraki Sayfa', exact: true })).toHaveCSS('height', '32px');
      const title = (await heading.locator('h1').boundingBox())!, button = (await heading.getByRole('link', { name: 'Yeni Talep', exact: true }).boundingBox())!;
      expect(button.x).toBeGreaterThan(title.x + title.width);
      expect(Math.abs(button.y + button.height / 2 - title.y - title.height / 2)).toBeLessThan(2);
      if (width === 390) await page.screenshot({ path: `.local/customer-compact-heading-${theme}.png`, fullPage: true });
    }
    await fits(page);
  }
});

test('order creation opens checkout without waiting for notification refresh', async ({ page }) => {
  await mockPortal(page);
  let holdRefresh = false;
  let release!: () => void;
  const pendingRefresh = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/notifications**', async route => {
    if (holdRefresh) await pendingRefresh;
    await route.fallback();
  });
  await page.setViewportSize({ width: 390, height: 950 });
  await page.goto('/customer/agreements?view=store');
  await page.getByRole('textbox', { name: 'Satın alınacak kredi sayısı', exact: true }).fill('10');
  await page.getByRole('button', { name: 'Özeti Gör', exact: true }).click();
  await expect(page.locator('.credit-quote')).toContainText('15.000,00');
  holdRefresh = true;
  try {
    await page.getByRole('button', { name: 'Sipariş Oluştur', exact: true }).click();
    await expect(page).toHaveURL(/view=checkout&orderId=order/, { timeout: 3000 });
    const heading = page.locator('.credit-checkout-heading');
    await expect(heading).toContainText('Sipariş #36');
    await expect(page.locator('.credit-checkout-value')).toContainText('14 Kredi=');
    await fits(page);
    await page.locator('.credit-checkout').screenshot({ path: '.local/checkout-summary-compact.png' });
  } finally {
    release();
  }
});

test('customer mobile composer shows channels below and expands selected files inside the input area', async ({ page }) => {
  await mockPortal(page);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height:950 });
    await page.goto('/customer/tickets/ticket');
    const composer = page.locator('.composer');
    await expect(page.locator('.ticket-properties').getByRole('button', { name:'Proje', exact:true })).toHaveCount(0);
    await expect(composer.getByRole('textbox', { name:'Yanıtınız', exact:true })).toBeVisible();
    await composer.locator('input[type=file]').setInputFiles([1,2,3].map(n => ({ name:`note-${n}.txt`, mimeType:'text/plain', buffer:Buffer.from('test attachment') })));
    if (width <= 640) {
      await expect(page.locator('.ticket-properties')).toBeVisible();
      await expect(composer.locator('.composer-tabs')).toBeHidden();
      await expect(composer.locator('.composer-mobile-channel')).toBeVisible();
      const count = composer.getByRole('button', { name:'3 seçili dosyayı göster veya gizle', exact:true });
      await expect(count).toHaveText('+3');
      const areaBefore = (await composer.locator('.composer-input-area').boundingBox())!;
      const countBox = (await count.boundingBox())!;
      expect(Math.abs(countBox.x + countBox.width - areaBefore.x - areaBefore.width + 10)).toBeLessThan(2);
      await expect(composer.locator('.composer-file-list:visible')).toHaveCount(0);
      await count.focus();
      await page.keyboard.press('Space');
      await expect(count).toHaveAttribute('aria-expanded','true');
      await expect(composer.locator('.composer-input-area .composer-file-list li')).toHaveCount(3);
      const areaAfter = (await composer.locator('.composer-input-area').boundingBox())!;
      expect(areaAfter).toEqual(areaBefore);
      const text = composer.getByRole('textbox', { name:'Yanıtınız', exact:true });
      await text.fill('Uzun yanıt metni. '.repeat(40));
      await expect(text).toHaveValue('Uzun yanıt metni. '.repeat(40));
      await expect(composer.locator('.composer-input-area .composer-file-list')).toHaveCount(0);
      await count.click();
      const textBox = (await text.boundingBox())!;
      const fileBox = (await composer.locator('.composer-input-area .composer-file-list').boundingBox())!;
      expect(fileBox.y).toBeGreaterThan(textBox.y);
      expect(fileBox.y + fileBox.height).toBeLessThanOrEqual(textBox.y + textBox.height);
      expect((await composer.locator('.composer-input-area').boundingBox())!).toEqual(areaBefore);
      await composer.getByRole('button', { name:'note-1.txt kaldır', exact:true }).click();
      await expect(composer.locator('.composer-file-count')).toHaveText('+2');
      const channel = (await composer.locator('.composer-mobile-channel').boundingBox())!;
      const tools = (await composer.locator('.composer-tools').boundingBox())!;
      expect(channel.x + channel.width).toBeLessThanOrEqual(tools.x + 1);
      if (width === 390) await page.screenshot({ path:'.local/customer-mobile-composer-files.png', fullPage:true });
    } else {
      await expect(page.locator('.ticket-properties')).toBeVisible();
      await expect(composer.locator('.composer-tabs')).toBeVisible();
      await expect(composer.locator('.composer-mobile-files')).toBeHidden();
      await expect(composer.locator('.composer-desktop-files .composer-file-list li')).toHaveCount(3);
    }
    await fits(page);
  }
});

test('mobile profile fields align text and password toggles inside their borders', async ({ page }) => {
  await mockPortal(page);
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 950 });
      await page.goto('/customer/profile');
      await expect(page.locator('.profile-form')).toBeVisible();
      await expect(page.locator('.profile-role')).toHaveCSS('border-radius', '5px');
      for (const label of await page.locator('.profile-form label:has(> .field-label)').all()) {
        const border = (await label.boundingBox())!;
        const input = (await label.locator('input').boundingBox())!;
        expect(border.height).toBe(40);
        expect(Math.abs(input.y + input.height / 2 - border.y - border.height / 2)).toBeLessThan(2);
        expect(Math.abs(input.x - border.x - 10), await label.locator('.field-label').innerText()).toBeLessThan(2);
      }
      await fits(page);
      if (width === 390) await page.screenshot({ path: `.local/profile-aligned-${theme}.png`, fullPage: true });
    }
  }
});

test('top-up total matches the credit input size and stays read-only', async ({ page }) => {
  await mockPortal(page);
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      await page.goto('/customer/agreements?view=store');
      const input = page.locator('.credit-topup-fields > label:not(.credit-topup-total)');
      const total = page.locator('.credit-topup-total');
      await expect(input).toBeVisible();
      const field = (await input.boundingBox())!, box = (await total.boundingBox())!;
      expect(Math.abs(box.width - field.width)).toBeLessThan(2);
      expect(Math.abs(box.height - field.height)).toBeLessThan(2);
      await expect(total.locator('input')).not.toBeEditable();
      await page.getByRole('textbox', { name: 'Satın alınacak kredi sayısı', exact: true }).fill('10');
      await expect(page.getByLabel('Toplam tutar', { exact: true })).toHaveValue(/.*15.000,00/);
      await fits(page);
      if (width === 1440 || width === 390) await page.locator('.credit-topup-fields').screenshot({ path: `.local/topup-total-${theme}-${width}.png` });
    }
  }
});

test('subscription columns use available width with records and empty results', async ({ page }) => {
  await mockPortal(page);
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    for (const width of [768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      await page.goto('/customer/agreements?view=subscriptions');
      const table = page.getByRole('table', { name: 'Abonelik Listesi', exact: true });
      await expect(table.locator('tbody tr').first()).toContainText('Destek paketi');
      const end = (await table.locator('.subscription-end-column').boundingBox())!;
      const bounds = (await table.boundingBox())!;
      expect(Math.abs(end.x + end.width - bounds.x - bounds.width)).toBeLessThan(2);
      await expect(table.locator('td[data-label="Dönem bitişi"]')).toHaveCSS('text-align', 'right');
      await fits(page);
      if (width === 1440) await table.screenshot({ path: `.local/subscription-columns-${theme}.png` });
    }
  }
  await page.route('**/api/v1/my/credit-store/subscriptions?**', route => route.fulfill({ json: { data: [], pagination: { page: 1, total: 0, totalPages: 1 } } }));
  await page.reload();
  const empty = page.locator('.credit-subscriptions tbody td[colspan]');
  await expect(empty).toHaveAttribute('colspan', '5');
  await fits(page);
});

test('customer empty inbox stays compact and filters remain accessible', async ({ page }) => {
  await mockPortal(page);
  await page.route('**/api/v1/conversations?*', route => route.fulfill({ json: { success: true, data: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 1 } } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/customer/tickets');
  await expect(page.getByRole('heading', { name: 'Burada Henüz Talep Yok', exact: true })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Taleplerde Ara', exact: true })).toBeVisible();
  expect((await page.locator('.ticket-panel > .empty').boundingBox())!.height).toBeLessThan(230);
  await page.getByRole('button', { name: 'Talep Filtreleri', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Önceliğe Göre Filtrele', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Talep Filtreleri', exact: true }).click();
  await fits(page);
  await page.screenshot({ path: '.local/customer-mobile-empty.png', fullPage: true });
});

test('company customer credit history shows compact movements and people on phones', async ({ page }) => {
  await mockPortal(page);
  await page.route('**/api/v1/customers/customer/agreements', route => route.fulfill({ json: { success: true, data: { customer, parent: null, children: [{ id: 'person', name: 'Şirket kullanıcısı' }], agreements: [], charges: [], availableCredits: 11 } } }));
  await page.route('**/api/v1/customers/customer/agreements/credit-history?*', route => {
    const people = new URL(route.request().url()).searchParams.get('view') === 'people';
    return route.fulfill({ json: { success: true, data: people ? [{ id: 'person', name: 'Şirket kullanıcısı', ticketCount: 1, net: 5, spent: 5, returned: 0 }] : [{ id: 'movement', credits: 5, kind: 'USED', createdAt: ticket.createdAt, agreement: { name: 'Aylık destek' }, conversation: ticket }], summary: { net: 5, spent: 5, returned: 0, tickets: 1 }, people: [{ id: 'person', name: 'Şirket kullanıcısı' }], agreements: [], pagination: { page: 1, totalPages: 1, total: 1 } } });
  });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/customer/agreements?view=history');
    const filter = page.getByRole('button', { name: 'Kredi Hareketi Filtreleri', exact: true });
    await expect(page.getByRole('button', { name: 'Kredi kişisi', exact: true })).toBeHidden();
    await filter.click();
    await expect(page.getByRole('button', { name: 'Kredi kişisi', exact: true })).toBeVisible();
    await filter.click();
    const table = page.getByRole('table', { name: 'Kredi Hareketleri', exact: true });
    await expect(table.getByRole('link', { name: '#TK-00050', exact: true })).toBeVisible();
    await table.getByRole('button', { name: /kredi hareketi detayları/ }).click();
    await expect(table.locator('.customer-row-detail').first()).toBeVisible();
    await fits(page);
    expect(await table.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Kişilere göre kullanım', exact: true }).click();
    const people = page.getByRole('table', { name: 'Kişilere göre kredi kullanımı', exact: true });
    await expect(people.getByRole('button', { name: 'Şirket kullanıcısı', exact: true })).toBeVisible();
    expect(await people.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await fits(page);
    if (width === 390) await page.screenshot({ path: '.local/customer-mobile-company-history.png', fullPage: true });
  }
});
