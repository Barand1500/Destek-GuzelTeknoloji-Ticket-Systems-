import { test, expect, type Page } from '@playwright/test';

test('department actions share the status row on phones', async ({ page }) => {
  await workspace(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/departments');
    const row = page.locator('.department-table .responsive-record').first();
    const actions = row.locator('.responsive-command');
    await expect(actions).toBeHidden();
    const toggle = (await row.locator('.staff-row-toggle').boundingBox())!;
    await expect(row.locator('.responsive-summary[data-label="Durum"]')).toBeHidden();
    await row.locator('.staff-row-toggle').click();
    await expect(actions).toBeVisible();
    const status = (await row.locator('.responsive-summary[data-label="Durum"]').boundingBox())!;
    const buttons = (await actions.boundingBox())!;
    expect(Math.abs(status.y + status.height / 2 - buttons.y - buttons.height / 2)).toBeLessThan(2);
    expect(status.x + status.width).toBeLessThanOrEqual(buttons.x);
    expect(status.y).toBeGreaterThanOrEqual(toggle.y + toggle.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (width === 390) await row.screenshot({ path: '.local/department-mobile-inline-actions.png' });
    await row.locator('.staff-row-toggle').click();
    await expect(row.locator('.responsive-summary[data-label="Durum"]')).toBeHidden();
    await expect(actions).toBeHidden();
  }
});

test('category edit and delete actions show only icons on phones', async ({ page }) => {
  await workspace(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const section of ['', '?section=statuses', '?section=priorities']) {
      await page.goto('/admin/tags' + section);
      const row = page.locator('.catalog-table .responsive-record').first();
      await row.locator('.staff-row-toggle').click();
      const actions = row.locator('.management-actions > button');
      expect(await actions.count()).toBeGreaterThan(0);
      for (const action of await actions.all()) {
        await expect(action).toBeVisible();
        await expect(action).toHaveCSS('font-size', '0px');
        expect(await action.evaluate(el => getComputedStyle(el, '::before').backgroundImage)).not.toBe('none');
        const box = (await action.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(40);
        expect(box.height).toBeGreaterThanOrEqual(40);
        await expect(action).toHaveAccessibleName(/Düzenle|Sil/);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      if (width === 390 && section.includes('priorities')) await row.screenshot({ path: '.local/category-mobile-action-icons.png' });
    }
  }
});

async function workspace(page: Page, theme = 'dark') {
  await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
  const customer = { id: 'customer', name: 'Uzun İsimli Örnek Müşteri', company: 'Güzel Teknoloji Destek Hizmetleri', email: 'uzun.musteri.adresi@example.test', phone: '05301234567', isActive: true, availableCredits: 15 };
  const department = { id: 'department', name: 'Teknik Destek ve Müşteri İlişkileri', isActive: true };
  const person = { id: 'person', name: 'Uzun İsimli Destek Personeli', email: 'uzun.personel.adresi@example.test', phone: '05301234567', role: 'AGENT', isActive: true, departments: [{ department }], skills: [] };
  const ticket = { id: 'ticket', number: 136, subject: 'Mobil görünümde okunabilir uzun destek talebi başlığı', channel: 'TICKET', status: 'CLOSED', priority: 'NORMAL', customer, department, tags: [], createdBy: person, createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-20T10:00:00Z', creditCharge: { credits: 15 } };
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    let data: unknown = [];
    if (path === '/auth/refresh') data = { accessToken: 'test', user: { id: 'admin', name: 'Yönetici', role: 'ADMIN' } };
    if (path === '/profile') data = {...person,id:'admin',role:'ADMIN'};
    if (path === '/auth/security') data = { enabled: false };
    if (path === '/public/license') data = { enabled: false, valid: true, status: 'DISABLED' };
    if (path === '/customers') data = [customer];
    if (path === '/customers/customer') data = customer;
    if (path === '/customers/customer/relations') data = { customer, children: [] };
    if (path === '/users') data = [person];
    if (path === '/roles') return route.fulfill({json:{data:[{id:'role',name:'Teknik Destek Uzman?',description:'Teknik destek ekibi',scope:'DEPARTMENT',permissions:['conversations.view'],userCount:1}],templates:[],groups:[]}});
    if (path === '/notifications') data = [{id:'notice',title:'Yeni Talep',message:'Uzun bildirim a??klamas?',createdAt:ticket.createdAt,isRead:false}];
    if (path === '/departments') data = [department];
    if (path === '/websites') data = [{ id: 'project', name: 'Örnek Destek Projesi', url: 'https://example.test', isActive: true, guideFileCount: 0 }];
    if (path === '/conversations') data = [ticket];
    if (path === '/integrations/form/sources') data = [{ id: 'source', name: 'Destek Sitesi', enabled: true }];
    if (path === '/skill-catalog') data = { categories: [{id:'category',name:'Teknik Destek'}], levels: [{id:'level',name:'Uzman',rank:1}], skills: [{id:'skill',name:'Sunucu Y?netimi',categoryId:'category'}] };
    if (path === '/status-options') data = [{id:'status',name:'Kapal?',code:'CLOSED',color:'#667788',isActive:true}];
    if (path === '/priority-options') data = [{id:'priority',name:'Normal',code:'NORMAL',color:'#667788',isActive:true}];
    if (path === '/saved-replies') data = [{id:'reply',title:'Destek Yan?t?',body:'Uzun destek yan?t? i?eri?i',author:person}];
    if (path === '/announcement-templates') data = [{id:'template',label:'Toplant? hat?rlatmas?',title:'Ekip Toplant?s?',body:'Toplant? i?in uzun a??klama'}];
    if (path === '/activity-logs') data = [{id:'log',action:'CUSTOMER_UPDATED',description:'M??teri bilgileri g?ncellendi',createdAt:ticket.createdAt,user:person}];
    if (path === '/credit-sales/orders') data = [{id:'order',number:2106,kind:'TOP_UP',name:'Ek kredi',credits:100,total:'250',currency:'TRY',unitPrice:'2.50',validityDays:365,status:'PENDING',createdAt:ticket.createdAt,customer}];
    if (path === '/credit-sales/subscriptions') data = [{id:'subscription',name:'Destek Paketi',amount:'250',currency:'TRY',credits:100,periodMonths:1,status:'ACTIVE',customer,currentEndsOn:'2026-12-20T10:00:00Z'}];
    if (path === '/integrations') data = { emailEnabled: true, smtpEnabled: false, imapEnabled: false, imapAuthType: 'PASSWORD', emailNotifications: {} };
    if (path === '/integrations/inbound-warnings') data = { total: 0, items: [] };
    if (path === '/integrations/form') data = { enabled: true, title: 'Destek Talebi', departmentId: null };
    if (path === '/integrations/turnstile') data = { enabled: false, siteKey: '', secretConfigured: false };
    if (path === '/reports') data = { period: { from: '2026-11-01', to: '2026-11-26' }, total: 0, statuses: {}, priorities: {}, departments: [], staff: [], daily: [], firstResponseMinutes: null, resolutionMinutes: null };
    if (path === '/staff-presence') data = { staff: [{ id: 'person', name: person.name, role: 'AGENT', departments: [department.name], state: 'ONLINE', page: 'Uzun başlıklı müşteri destek görüşmesi', answeredToday: 2, resolvedToday: 1, answeredTotal: 20, openAssigned: 3, averageFirstResponseMinutes: 5, lastSeenAt: ticket.createdAt, lastActivityAt: ticket.createdAt, lastReplyAt: ticket.createdAt }], idleMinutes: 15 };
    if (path === '/files') data = [{ id: 'folder', name: 'Destek ve Kurulum Belgeleri', type: 'folder', parent: null, icon: 'folder', color: 'blue', createdAt: ticket.createdAt }, { id: 'file', name: 'Sunucu kurulum ve erişim adımları.pdf', type: 'file', parent: null, size: 1024, createdAt: ticket.createdAt, uploadedBy: person.name, uploaderId: 'admin' }];
    if (path === '/dashboard') data = { total: 8, unassigned: 6, conversationsToday: 1, activeAgents: 1, statuses: { OPEN: 6, CLOSED: 2 } };
    if (path === '/credit-sales/currencies') data = [{ code: 'TRY', name: 'Türk Lirası', rate: '1', rateType: 'ForexSelling', isActive: true, autoUpdate: false, apiUrl: '' }, { code: 'EUR', name: 'Euro', rate: '50', rateType: 'ForexSelling', isActive: true, autoUpdate: true, apiUrl: 'https://example.test' }];
    if (path === '/credit-sales') data = { settings: { enabled: true, currency: 'TRY', unitPrice: '2.50', minCredits: 1, maxCredits: 10000, validityDays: 365 }, plans: [{ id: 'plan', name: 'Teknik Destek Kredi Paketi', description: 'Uzun açıklamalı destek paketi', currency: 'TRY', credits: 100, price: '250', periodMonths: 1, active: true }] };
    if (path === '/credit-sales/payment-settings/gateways') data = { catalog: [], configured: [] };
    if (path === '/credit-sales/payment-settings' || path === '/credit-sales/payment-settings/akbank') data = { provider: 'iyzico', mode: 'sandbox', credentialsConfigured: false, enabled: false, publicUrl: 'https://support.example.test', testedAt: null, lastError: null };
    if (path === '/credit-sales/payment-settings/pending') data = { total: 0, data: [] };
    return route.fulfill({ json: { success: true, data, unreadCount: 7, pagination: { page: 1, limit: 15, total: Array.isArray(data) ? data.length : 0, totalPages: 1 } } });
  });
}

for (const theme of ['light', 'dark']) {
  test(`mobile lists expose complete records and aligned controls in ${theme}`, async ({ page }) => {
    await workspace(page, theme);
    for (const width of [320, 360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [path, table] of [['/admin/conversations', '.inbox-table-scroll table'], ['/admin/customers', '.customer-list-table'], ['/admin/users', '.users-table']]) {
        await page.goto(path);
        await expect(page.locator(`${table} tbody tr`).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        if (width <= 600) {
          const row = page.locator(`${table} tbody tr`).first();
          await expect(row).toHaveCSS('display', path === '/admin/customers' ? 'flex' : 'grid');
          expect((await row.boundingBox())!.height).toBeLessThan(260);
          const scroll = page.locator(table).locator('..');
          expect(await scroll.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          const details = row.locator('.staff-row-toggle');
          await details.focus();
          await page.keyboard.press('Space');
          await expect(details).toHaveAttribute('aria-expanded', 'true');
          if (path === '/admin/conversations') await expect(row.locator('td[data-label="Departman"]')).toBeVisible();
          if (path === '/admin/customers') await expect(row.locator('.customer-contact-cell')).toBeVisible();
          if (path === '/admin/users') await expect(row.locator('.users-department-text')).toBeVisible();
          await details.click();
          const search = page.locator('main .management-search input').first();
          expect((await search.boundingBox())!.width).toBeGreaterThan(width - 180);
          if (path === '/admin/conversations') {
            await page.getByRole('button', { name: 'Gelen Kutusu Filtreleri', exact: true }).click();
            const source = (await page.getByRole('button', { name: 'Kaynak Siteye Göre Filtrele', exact: true }).locator('..').boundingBox())!;
            const status = (await page.getByRole('button', { name: 'Duruma Göre Filtrele', exact: true }).locator('..').boundingBox())!;
            const priority = (await page.getByRole('button', { name: 'Önceliğe Göre Filtrele', exact: true }).locator('..').boundingBox())!;
            expect(Math.abs(source.width - status.width)).toBeLessThanOrEqual(1);
            expect(Math.abs(source.y - status.y)).toBeLessThanOrEqual(1);
            expect(priority.width).toBeGreaterThan(status.width);
          }
          for (const button of await page.locator('main .customer-search-row > button, main .inbox-delete > button, main .management-actions .icon-button').all()) {
            const box = await button.boundingBox();
            if (box) expect(box.height).toBeGreaterThanOrEqual(40);
          }
        } else if (width === 1440) {
          await expect(page.locator(`${table} tbody tr`).first()).toHaveCSS('display', 'table-row');
        }
        if (width === 390) {
          if (path === '/admin/customers') {
            await page.getByRole('button', { name: 'Filtreler', exact: true }).click();
            await page.locator('.customer-list-table .switch input').click();
            await expect(page).toHaveURL(/\/admin\/customers$/);
            await page.getByRole('button', { name: 'Toplu Sil', exact: true }).click();
            const selection = page.getByRole('checkbox', { name: 'Uzun İsimli Örnek Müşteri müşterisini seç' });
            await selection.check();
            await expect(selection).toBeChecked();
            await expect(page).toHaveURL(/\/admin\/customers$/);
            await page.getByRole('button', { name: 'Yeni Müşteri Ekle', exact: true }).click();
            await expect(page.getByRole('dialog')).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
            await page.getByRole('button', { name: 'Kapat', exact: true }).click();
          }
          if (path === '/admin/users') {
            await page.getByRole('switch', { name: 'Uzun İsimli Destek Personeli aktif', exact: true }).focus();
            await page.keyboard.press('Space');
            await expect(page).toHaveURL(/\/admin\/users$/);
            await expect(page.locator('.users-editor-editing')).toHaveCount(0);
          }
          await page.screenshot({ path: `.local/mobile-${path.split('/').pop()}-${theme}.png`, fullPage: true });
        }
      }
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/admin/conversations');
    await page.getByRole('button', { name: 'Gelen Kutusu Filtreleri', exact: true }).click();
    await expect(page.locator('.staff-inbox-sort')).toBeHidden();
    await page.getByRole('button', { name: 'Duruma Göre Filtrele', exact: true }).click();
    await page.getByRole('option', { name: 'Kapalı', exact: true }).click();
    await expect(page).toHaveURL(/status=CLOSED/);
    await page.getByRole('link', { name: '136 numaralı talebi aç' }).click();
    await expect(page).toHaveURL(/\/admin\/conversations\/ticket$/);
  });
}

for (const theme of ['light', 'dark']) test(`all main staff screens work on phones in ${theme}`, async ({ page }) => {
  await workspace(page, theme);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['dashboard', 'staff-presence', 'conversations', 'customers', 'users', 'phone-support?customerId=customer', 'files']) {
      await page.goto(`/admin/${path}`);
      await expect(page.locator('main h1')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      if (path === 'dashboard') {
        await expect(page.locator('.stat-card').first()).toBeVisible();
        if (width <= 390) {
          const search = page.getByRole('button', { name: 'Genel Aramayı Aç veya Kapat', exact: true });
          await search.click();
          await expect(page.getByRole('textbox', { name: 'Genel Arama', exact: true })).toBeFocused();
          await search.click();
          expect((await page.locator('.topbar').boundingBox())!.height).toBeLessThan(70);
          expect((await page.locator('.stat-card').first().boundingBox())!.height).toBeLessThanOrEqual(120);
        }
      }
      if (path === 'staff-presence') {
        await expect(page.locator('.presence-card')).toBeVisible();
        await page.getByRole('button', { name: /Çevrimdışı/ }).click();
        if (width <= 390) expect((await page.locator('.presence-summary').boundingBox())!.height).toBeLessThan(110);
        await expect(page.locator('.presence-card')).toHaveCount(0);
        await page.getByRole('button', { name: /Çevrimdışı/ }).click();
      }
      if (path.startsWith("phone-support")) await expect(page.locator(".phone-support-action-panel-v2")).toBeVisible();
      if (path === 'files') {
        await expect(page.locator('.file-card')).toHaveCount(2);
        await page.getByRole('button', { name: 'Liste Görünümü', exact: true }).click();
        await expect(page.locator('.files-grid')).toHaveClass(/list/);
        await page.getByRole('searchbox', { name: 'Dosyalarda ara', exact: true }).fill('Sunucu');
        await expect(page.locator('.file-card')).toHaveCount(1);
        if (width <= 390) {
          await expect(page.locator('.file-card-actions')).toHaveCSS('opacity', '1');
          for (const action of await page.locator('.file-card-actions button').all()) expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(40);
        }
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      }
      if (width === 390) await page.screenshot({ path: `.local/staff-mobile-${path.split('?')[0]}-${theme}.png`, fullPage: true });
    }
  }
  expect(errors).toEqual([]);
});

test('read-only staff can expand mobile records without edit or delete access', async ({ page }) => {
  await workspace(page);
  await page.route('**/api/v1/auth/refresh', route => route.fulfill({ json: { data: { accessToken: 'test', user: { id: 'reader', name: 'Görüntüleyen Personel', role: 'AGENT', rolePermissions: ['conversations.view', 'customers.view', 'users.view', 'files.view', 'dashboard.view'] } } } }));
  await page.setViewportSize({ width: 390, height: 900 });
  for (const [path, table] of [['conversations', '.inbox-table-scroll table'], ['customers', '.customer-list-table'], ['users', '.users-table']]) {
    await page.goto(`/agent/${path}`);
    const row = page.locator(`${table} tbody tr`).first();
    await expect(row).toBeVisible();
    const details = row.locator('.staff-row-toggle');
    await details.focus();
    await page.keyboard.press('Space');
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row.locator('.danger-icon')).toHaveCount(0);
    if (path === 'customers') {
      await expect(row.locator('.switch input')).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Yeni Müşteri Ekle', exact: true })).toHaveCount(0);
    }
    if (path === 'conversations') await expect(page.getByRole('button', { name: 'Talepleri Sil', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test('system guide stays concise, covers current tools and uses both sides of screenshots', async ({ page }) => {
  await workspace(page);
  await page.goto('/admin/guide/system');
  await expect(page.locator('.guide-screen-row')).toHaveCount(5);
  await expect(page.locator('.guide-directory-grid')).toContainText('Kredi ve Paketler');
  await expect(page.locator('.guide-directory-grid')).toContainText('Para Birimleri');
  await expect(page.locator('.guide-directory-grid')).toContainText('Ödeme Ayarları');
  await expect(page.locator('.guide-directory-grid')).toContainText('Takvim');
  expect((await page.locator('.guide-flow-section').innerText()).length).toBeLessThan(1500);
  for (const row of await page.locator('.guide-screen-row').all()) {
    await row.scrollIntoViewIfNeeded();
    await row.locator('img').first().evaluate(async (img: HTMLImageElement) => { await img.decode(); });
    expect(await row.locator('.guide-callout-list li p').evaluateAll(items => Math.max(...items.map(item => item.textContent!.length)))).toBeLessThan(160);
  }
  const placement = await page.locator('#phone').evaluate(row => {
    const image = row.querySelector('.guide-screen-media')!.getBoundingClientRect();
    const cards = [...row.querySelectorAll('.guide-callout-list li')].map(card => card.getBoundingClientRect());
    return { beside: cards.some(card => card.x >= image.right && card.y < image.bottom), below: cards.some(card => card.x < image.right && card.y >= image.bottom) };
  });
  expect(placement).toEqual({ beside: true, below: true });
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const id of ['customers', 'phone']) {
      const image = (await page.locator(`#${id} .guide-screen-media`).boundingBox())!;
      const cards = await page.locator(`#${id} .guide-callout-list li`).evaluateAll(elements => elements.map(el => ({ x: el.getBoundingClientRect().x, y: el.getBoundingClientRect().y, bottom: el.getBoundingClientRect().bottom })));
      const belowImage = cards.find(card => Math.abs(card.x - image.x) < 1 && card.y >= image.y + image.height);
      if (belowImage) expect(belowImage.y - image.y - image.height, `${id} at ${width}px`).toBeLessThanOrEqual(16);
      else expect(cards.at(-1)!.y).toBeLessThan(image.y + image.height);
    }
    await page.locator('#customers').screenshot({ path: `.local/guide-customers-${width}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('#phone').screenshot({ path: '.local/guide-phone-layout.png' });
  await page.locator('#dashboard .guide-shot-link').click();
  await expect(page.locator('.guide-fullscreen')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.guide-fullscreen')).toHaveCount(0);
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.locator('#phone').screenshot({ path: `.local/guide-phone-${width}.png` });
  }
});

test('management, payment and integration controls fit phone and tablet widths', async ({ page }) => {
  await workspace(page);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/admin/tags', '/admin/tags/skills', '/admin/departments', '/admin/websites', '/admin/project-guide', '/admin/surveys', '/admin/reports', '/admin/saved-replies', '/admin/settings/currencies', '/admin/settings/payments', '/admin/credit-sales', '/admin/integrations/channels', '/admin/response-time-rules', '/admin/files', '/admin/phone-support']) {
      await test.step(`${path} at ${width}`, async () => {
        await page.goto(path);
        await expect(page.locator('main').first()).toBeVisible();
        await expect(page.locator('main input, main button').first()).toBeVisible();
        await expect(page.locator('main').first()).not.toContainText(/Yükleniyor|yükleniyor/);
        expect(errors, path).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path).toBe(true);
        const clipped = await page.locator('main .button, main label:has(> .field-label), main .styled-dropdown-trigger').evaluateAll(elements => elements.filter(el => {
          const box = el.getBoundingClientRect();
          return !el.closest('table') && box.width && (box.x < 0 || box.right > innerWidth + 1);
        }).map(el => ({ text: el.textContent, width: el.getBoundingClientRect().width })));
        expect(clipped, path).toEqual([]);
        if (path === '/admin/settings/currencies') {
          const scroller = page.locator('.currency-list-card .management-table-wrap');
          expect(await scroller.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(width > 640);
          await page.screenshot({ path: `.local/currencies-layout-${width}.png`, fullPage: true });
        }
      });
    }
  }
});

test('dashboard legend uses the right side when the card has room', async ({ page }) => {
  await workspace(page);
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/dashboard');
    const chart = page.locator('.status-pie');
    await expect(chart.locator('strong')).toHaveText('8');
    const pie = (await chart.boundingBox())!;
    const legend = (await page.locator('.status-chart-legend').boundingBox())!;
    if (width === 320) expect(legend.y).toBeGreaterThanOrEqual(pie.y + pie.height);
    else expect(legend.x).toBeGreaterThanOrEqual(pie.x + pie.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.locator('.status-chart-card').screenshot({ path: `.local/dashboard-legend-${width}.png` });
  }
});

for (const theme of ['dark', 'light']) test('financial rows keep status and details together and hide commands in '+theme, async ({ page }) => {
  await workspace(page, theme);
  await page.route('**/api/v1/credit-sales/orders?**', route => route.fulfill({ json: { data: [{ id: 'transfer', number: 2106, kind: 'TOP_UP', name: 'Ek kredi', credits: 100, total: '15000', currency: 'TRY', validityDays: 365, status: 'PENDING', bankTransferPending: true, createdAt: '2026-11-20T10:00:00Z', customer: { id: 'customer', name: 'Örnek Müşteri', company: 'Destek Hizmetleri' } }], pagination: { page: 1, total: 1, totalPages: 1 } } }));
  for (const width of [320, 390, 640, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['orders', 'subscriptions']) {
      await page.goto('/admin/credit-sales?view=' + view);
      const row = page.locator('.credit-orders .responsive-record').first();
      await expect(row).toBeVisible();
      const toggle = row.locator('.responsive-toggle-cell button');
      const actions = row.locator('.customer-row-actions');
      if (width <= 640) {
        for (const action of await actions.all()) await expect(action).toBeHidden();
        const status = (await row.locator('.customer-row-status').boundingBox())!;
        const details = (await toggle.boundingBox())!;
        expect(Math.abs(status.y + status.height / 2 - details.y - details.height / 2)).toBeLessThan(2);
        expect((await row.boundingBox())!.height).toBeLessThan(160);
        const title = (await row.locator('.customer-row-title').boundingBox())!;
        await toggle.focus(); await page.keyboard.press('Space');
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        for (const action of await actions.all()) {
          await expect(action).toBeVisible();
          expect((await action.boundingBox())!.x + (await action.boundingBox())!.width).toBeCloseTo((await row.boundingBox())!.x + (await row.boundingBox())!.width - 15, 0);
        }
        expect((await row.locator('.customer-row-title').boundingBox())!.y).toBe(title.y);
        for (const action of await actions.all()) {
          await expect(action).toBeVisible();
          expect((await action.boundingBox())!.y).toBeGreaterThanOrEqual((await row.locator('td[data-label="Kredi"]').boundingBox())!.y);
        }
        if (width === 390) await row.screenshot({ path: `.local/financial-${view}-${theme}.png` });
        await toggle.click();
        for (const action of await actions.all()) await expect(action).toBeHidden();
      } else {
        await expect(toggle).toBeHidden();
        for (const action of await actions.all()) await expect(action).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
  }
});

for (const theme of ['dark', 'light']) {
 test('settings have expandable mobile records and working filters in '+theme, async ({page}) => {
  await workspace(page,theme);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  for(const width of [320,390,1440]) {
   await page.setViewportSize({width,height:900});
   for(const path of ['/admin/departments','/admin/tags','/admin/tags?section=statuses','/admin/tags?section=priorities','/admin/tags/skills','/admin/websites','/admin/saved-replies','/admin/saved-replies?tab=templates','/admin/activity-logs','/admin/settings/currencies','/admin/notifications','/admin/roles','/admin/credit-sales?view=orders','/admin/credit-sales?view=subscriptions']) {
    await page.goto(path);
    const row=page.locator('.staff-responsive-table tbody .responsive-record').first();
    await expect(row,path).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path).toBe(true);
    if(width<641) {
     await expect(row).toHaveCSS('display',path.includes('/credit-sales') ? 'grid' : 'flex');
     const table=page.locator('.staff-responsive-table').first();
     expect(await table.evaluate(el=>el.scrollWidth<=el.clientWidth+1),path).toBe(true);
     const toggle=row.locator('.responsive-toggle-cell button');
     for(const command of await row.locator('.responsive-command').all()) await expect(command).toBeHidden();
     await toggle.focus();await page.keyboard.press('Space');
     await expect(toggle).toHaveAttribute('aria-expanded','true');
     for(const detail of await row.locator('.responsive-detail').all()) await expect(detail).toBeVisible();
     await toggle.click();
     const filters=page.locator('main .management-filter-toggle, main .customer-filter-toggle').first();
     if(await filters.count()) {
      const field=page.locator('main .management-search, main .credit-orders-search, main .notification-search').first();
      const before=(await field.boundingBox())!;const filterBox=(await filters.boundingBox())!;
      expect(Math.abs(before.y-filterBox.y),path).toBeLessThan(4);
      expect(Math.abs(before.height-filterBox.height),path).toBeLessThan(2);
      await expect(filters).toHaveCSS('font-size','14px');
      await filters.click();await expect(filters).toHaveAttribute('aria-expanded','true');
      expect(Math.abs((await field.boundingBox())!.width-before.width),path).toBeLessThan(2);
      const limit=page.locator('main .management-page-size');
      if(await limit.count()) await expect(limit).toBeVisible();
     }
     for(const action of await row.locator('.management-actions button, .customer-row-actions button, .customer-row-actions a').all()) {
      if(await action.isVisible()) {const box=(await action.boundingBox())!;expect(box.x+box.width).toBeLessThanOrEqual(width);expect(box.height).toBeGreaterThanOrEqual(40);}
     }
     if(width===390) await page.screenshot({path:'.local/settings-'+path.split('/').pop()!.replace(/[^a-z]/gi,'-')+'-'+theme+'.png',fullPage:true});
    } else await expect(row).toHaveCSS('display','table-row');
   }
  }
  expect(errors).toEqual([]);
 });
}

test('remaining admin settings forms fit phones', async ({page}) => {
 await workspace(page);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 for(const width of [320,390,1440]) {
  await page.setViewportSize({width,height:900});
  for(const path of ['/admin/credit-sales','/admin/settings/payments','/admin/integrations/channels','/admin/response-time-rules','/admin/profile']) {
   await page.goto(path);await expect(page.locator('main h1').first()).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path).toBe(true);
   if(path.endsWith('/channels')) for(const name of ['SMS','WhatsApp','Form','Cloudflare']) {
    await page.getByRole('tab',{name,exact:true}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name).toBe(true);
   }
   if(path.endsWith('/channels') && width < 641) {
    const tabs=await page.locator('.integration-tabs-row [role="tab"], .integration-tabs-row > .integration-info-button').all();
    const boxes=await Promise.all(tabs.map(tab=>tab.boundingBox()));
    expect(boxes).toHaveLength(6);
    expect(Math.max(...boxes.map(box=>box!.width))-Math.min(...boxes.map(box=>box!.width))).toBeLessThan(1);
    for(const box of boxes) expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(boxes[3]!.y-boxes[5]!.y)).toBeLessThan(1);
    await page.getByRole('tab',{name:'E-Posta',exact:true}).click();
    if(width===390) await page.screenshot({path:'.local/integrations-compact-mobile.png',fullPage:true});
   }
  }
 }
 expect(errors).toEqual([]);
});

test('sorting is hidden throughout mobile lists and remains available on desktop', async ({ page }) => {
 await workspace(page);
 const paths=['/admin/conversations','/admin/customers','/admin/users','/admin/departments','/admin/tags','/admin/tags?section=statuses','/admin/websites'];
 for(const width of [320,390,640]) {
  await page.setViewportSize({width,height:900});
  for(const path of paths) {
   await page.goto(path);
   await expect(page.locator('main .management-search').first()).toBeVisible();
   const filters=page.locator('main .staff-filter-toggle, main .management-filter-toggle').first();
   if(await filters.isVisible()) await filters.click();
   for(const control of await page.locator('main .staff-mobile-sort, main .staff-sort-actions, main .responsive-sorting, main .management-mobile-sorting-slot').all()) await expect(control,path).toBeHidden();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path).toBe(true);
   if(path==='/admin/conversations') {
    const priority=page.locator('.filters > .styled-dropdown').last();
    const widthOfFilters=(await page.locator('.staff-filter-search-row').boundingBox())!.width;
    expect(Math.abs((await priority.boundingBox())!.width-widthOfFilters)).toBeLessThan(2);
   }
  }
 }
 await page.setViewportSize({width:1440,height:900});
 for(const path of ['/admin/conversations','/admin/users','/admin/departments','/admin/tags']) {
  await page.goto(path);
  const sort=page.locator('main th button.inbox-sort-button, main th button.management-sort-button').first();
  await expect(sort,path).toBeVisible();
  await sort.click();
  await expect(page.locator('main th[aria-sort=ascending], main th[aria-sort=descending]').first()).toBeVisible();
 }
});

test('customer and staff directories keep filters aligned when expanded',async({page})=>{
 await workspace(page);await page.setViewportSize({width:390,height:900});
 for(const path of ['/admin/customers','/admin/users']) {
  await page.goto(path);
  const field=page.locator('main .management-search').first();
  const toggle=page.getByRole('button',{name:'Filtreler',exact:true});
  await expect(toggle).toBeVisible();await expect(page.locator('main .management-page-size')).toBeHidden();
  const before=(await field.boundingBox())!;const toggleBox=(await toggle.boundingBox())!;
  expect(Math.abs(before.y-toggleBox.y)).toBeLessThan(4);
  await toggle.click();await expect(page.locator('main .management-page-size')).toBeVisible();
  expect(Math.abs(before.width-(await field.boundingBox())!.width)).toBeLessThan(2);
  await expect(page.locator('.staff-sort-actions')).toBeHidden();
  const sizeBox=(await page.locator('main .management-page-size').boundingBox())!;
  if(path.endsWith('/customers')) {
   const actions=await page.locator('.customer-search-row .customer-merge-trigger,.customer-search-row .customer-bulk-delete-button,.customer-search-row .customer-add-button').all();
   const boxes=await Promise.all(actions.map(action=>action.boundingBox()));
   expect(Math.max(...boxes.map(box=>box!.y))-Math.min(...boxes.map(box=>box!.y))).toBeLessThan(2);
   expect(Math.abs(boxes[0]!.y-sizeBox.y)).toBeLessThan(2);
  }
  await toggle.click();await expect(page.locator('.staff-sort-actions')).toBeHidden();
  if(path.endsWith('/customers')) {
   for(const action of await page.locator('.customer-search-row .customer-merge-trigger,.customer-search-row .customer-bulk-delete-button,.customer-search-row .customer-add-button').all()) await expect(action).toBeHidden();
   await expect(page.getByText('Müşteriyi Aç', {exact:true})).toHaveCount(0);
  }
  const row=page.locator(path.endsWith('/customers') ? '.customer-list-table tbody tr' : '.users-table tbody tr').first();
  const actions=row.locator('td[data-label="İşlemler"]');
  await expect(actions).toBeHidden();
  await row.locator('.staff-row-toggle').click();
  await expect(actions).toBeVisible();
  const group=row.locator('td[data-label="İşlemler"] .management-actions');
  await expect(group).toHaveCSS('justify-content','flex-end');
  for(const width of [320,390]) {
   await page.setViewportSize({width,height:900});
   const actionBox=(await group.boundingBox())!;
   const toggleBox=(await row.locator('.staff-row-toggle').boundingBox())!;
   if(path.endsWith('/customers')) {
    expect(actionBox.y).toBeGreaterThanOrEqual(toggleBox.y+toggleBox.height);
    const contactBox=(await row.locator('.customer-contact-cell').boundingBox())!;
    expect(actionBox.x).toBeGreaterThanOrEqual(contactBox.x+contactBox.width);
   } else {
    expect(Math.abs(actionBox.y+actionBox.height/2-toggleBox.y-toggleBox.height/2)).toBeLessThan(2);
    expect(actionBox.x+actionBox.width).toBeLessThanOrEqual(toggleBox.x);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await page.screenshot({path:'.local/directory-'+path.split('/').pop()+'.png',fullPage:true});
  if(path.endsWith('/customers')) {
   await row.locator('td[data-label="Şirket"] strong').click();
   await expect(page).toHaveURL(/\/admin\/customers\/customer$/);
  }
 }
});

test('compact settings put details beside short titles and wrap long titles', async ({page}) => {
 await workspace(page);
 await page.route('**/api/v1/websites?**',route=>route.fulfill({json:{data:[
  {id:'short',name:'Kısa',url:'https://example.test',isActive:true,guideFileCount:0},
  {id:'long',name:'ÇokUzunDestekProjesiAdı'.repeat(8),url:'https://example.test/long',isActive:true,guideFileCount:0},
 ],pagination:{page:1,limit:15,total:2,totalPages:1}}}));
 for(const width of [320,390]) {
  await page.setViewportSize({width,height:900});await page.goto('/admin/websites');
  const rows=page.locator('.responsive-record');await expect(rows).toHaveCount(2);
  for(const index of [0,1]) {
   const row=rows.nth(index);
   const title=(await row.locator('.responsive-primary').boundingBox())!;
   const toggle=(await row.locator('.responsive-toggle-cell').boundingBox())!;
   if(index===0) expect(Math.abs(title.y+title.height/2-toggle.y-toggle.height/2)).toBeLessThan(2);
   else expect(toggle.y).toBeGreaterThanOrEqual(title.y+title.height);
   await expect(row.locator('.responsive-command')).toBeHidden();
   await row.locator('.staff-row-toggle').click();
   await expect(row.locator('.responsive-command')).toBeVisible();
   await expect(row.locator('.responsive-command .management-actions')).toHaveCSS('justify-content','flex-end');
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  if(width===390) await page.screenshot({path:'.local/compact-details-wrap.png',fullPage:true});
 }
});

for(const theme of ['dark','light']) test('expanded record actions use available horizontal space in '+theme, async({page})=>{
 await workspace(page,theme);
 const customer={id:'customer',name:'YUNUS DURGUN',company:'Yunus',email:'yunus@example.com',phone:'05412584474',isActive:true,availableCredits:250};
 await page.route('**/api/v1/customers?**',route=>route.fulfill({json:{data:[customer],pagination:{page:1,limit:15,total:1,totalPages:1}}}));
 await page.route('**/api/v1/saved-replies?**',route=>route.fulfill({json:{data:[{id:'reply',title:'Yanıt',body:'Tamam',author:{name:'Yunus'}}],pagination:{page:1,limit:15,total:1,totalPages:1}}}));
 for(const width of [320,390]) {
  await page.setViewportSize({width,height:900});
  for(const path of ['/admin/customers','/admin/settings/currencies','/admin/tags','/admin/tags/skills','/admin/saved-replies']) {
   await page.goto(path);
   const row=page.locator(path.endsWith('/customers')?'.customer-list-table tbody tr':'.responsive-record').first();
   const toggle=row.locator('.staff-row-toggle');await expect(toggle).toBeVisible();await toggle.click();
   const actions=row.locator(path.endsWith('/customers')?'td[data-label="İşlemler"]':'.responsive-command');
   await expect(actions).toBeVisible();
   const actionBox=(await actions.boundingBox())!;
   const fields=await row.locator(path.endsWith('/customers')?'.customer-contact-cell':'.responsive-detail:not(.responsive-command)').all();
   const boxes=await Promise.all(fields.map(field=>field.boundingBox()));
   if(path.endsWith('/customers')) {
    const toggleBox=(await toggle.boundingBox())!;
    expect(actionBox.y).toBeGreaterThanOrEqual(toggleBox.y+toggleBox.height);
    expect(boxes.some(box=>box && Math.max(box.y,actionBox.y)<Math.min(box.y+box.height,actionBox.y+actionBox.height))).toBe(true);
   } else expect(boxes.some(box=>box && Math.max(box.y,actionBox.y)<Math.min(box.y+box.height,actionBox.y+actionBox.height)),path+' at '+width).toBe(true);
   expect(actionBox.x+actionBox.width).toBeLessThanOrEqual(width);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path).toBe(true);
   if(width===390) await page.screenshot({path:'.local/inline-actions-'+path.split('/').pop()+'-'+theme+'.png',fullPage:true});
   await toggle.click();await expect(actions).toBeHidden();
  }
 }
});

for(const theme of ['dark','light']) test('mobile inbox view selector and channel status badges fit in '+theme, async({page})=>{
 await workspace(page,theme);
 await page.addInitScript(()=>localStorage.setItem('helpdesk-inbox-tabs-admin',JSON.stringify({labels:{mail:'İletiler'},order:['all','mail','ticket','sms','whatsapp','form','mine','unassigned']})));
 await page.route('**/api/v1/conversations?**',route=>route.fulfill({json:{data:[
  {id:'ticket',number:136,subject:'Telefon talebi',channel:'TICKET',status:'CLOSED',priority:'NORMAL',customer:{id:'customer',name:'Yunus'},department:{id:'department',name:'Destek'},tags:[],createdAt:'2026-12-01T10:00:00Z',updatedAt:'2026-12-01T10:00:00Z'},
  {id:'multi',number:137,subject:'Birden fazla kanal',channel:'TICKET',replyChannels:['TICKET','EMAIL','WHATSAPP'],status:'OPEN',priority:'NORMAL',customer:{id:'customer',name:'Yunus'},department:{id:'department',name:'Destek'},tags:[],createdAt:'2026-12-01T10:00:00Z',updatedAt:'2026-12-01T10:00:00Z'},
 ],pagination:{page:1,limit:15,total:2,totalPages:1}}}));
 for(const width of [320,390,480,768,1440]) {
  await page.setViewportSize({width,height:900});
  await page.goto('/admin/conversations?status=CLOSED&page=2');
  const first=page.locator('.inbox-ticket-row').first();await expect(first).toBeVisible();
  if(width<=640) {
   await expect(page.locator('.ticket-panel > .tabs')).toBeHidden();
   const selector=page.getByRole('button',{name:'Gelen Kutusu Görünümü',exact:true});await expect(selector).toBeVisible();
   await selector.click();await page.getByRole('option',{name:'İletiler',exact:true}).click();
   await expect(page).toHaveURL(/category=EMAIL/);await expect(page).toHaveURL(/status=CLOSED/);
   expect(new URL(page.url()).searchParams.has('page')).toBe(false);
   await expect(selector).toContainText('İletiler');
   await selector.click();await page.getByRole('option',{name:'Telefon',exact:true}).click();await expect(page).toHaveURL(/category=TICKET/);
   const status=first.locator('td[data-label="Durum"]');
   await expect(status).toContainText('Telefon');await expect(status).toContainText('Kapalı');
   await expect(first.locator('td[data-label="Kanal"]')).toBeHidden();
   const channel=(await status.locator('.management-pill').boundingBox())!, badge=(await status.locator('.badge').boundingBox())!;
   expect(Math.abs(channel.y-badge.y)).toBeLessThan(2);
   await first.locator('.staff-row-toggle').click();await expect(first.locator('td[data-label="Kanal"]')).toBeHidden();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   if(width===390) await page.screenshot({path:'.local/inbox-view-and-channel-'+theme+'.png',fullPage:true});
  } else {
   await expect(page.locator('.staff-inbox-view-control')).toBeHidden();
   await expect(page.locator('.ticket-panel > .tabs')).toBeVisible();
   await expect(first.locator('td[data-label="Kanal"]')).toBeVisible();
   await expect(first.locator('.staff-inbox-channel')).toBeHidden();
  }
 }
});

test('expanding records keeps title and summary positions stable', async({page})=>{
 await workspace(page);
 for(const width of [320,390,480]) {
  await page.setViewportSize({width,height:900});
  for(const path of ['/admin/customers','/admin/users','/admin/settings/currencies','/admin/tags','/admin/tags/skills','/admin/websites','/admin/saved-replies']) {
   await page.goto(path);
   const customer=path.endsWith('/customers'), staff=path.endsWith('/users');
   const row=page.locator(customer?'.customer-list-table tbody tr':staff?'.users-table tbody tr':'.responsive-record').first();
   const selectors=customer?['td[data-label="Şirket"] strong','td[data-label="Kredi"]','td[data-label="Durum"]','.staff-row-toggle-cell']:staff?['td[data-label="Kullanıcı"] strong','.users-role-text']:['.responsive-primary','.responsive-toggle-cell'];
   const fields=selectors.map(selector=>row.locator(selector));
   const positions=async()=>{
    const origin=(await row.boundingBox())!;
    const result=[];
    for(const field of fields) if(await field.count()) {
     const box=(await field.boundingBox())!;result.push({x:box.x-origin.x,y:box.y-origin.y,width:box.width});
    }
    return result;
   };
   await expect(row).toBeVisible();const before=await positions();
   for(const expanded of [true,false,true,false]) {
    await row.locator('.staff-row-toggle').click();
    await expect(row.locator('.staff-row-toggle')).toHaveAttribute('aria-expanded',String(expanded));
    const after=await positions();
    for(let index=0;index<before.length;index++) for(const dimension of ['x','y','width'] as const) expect(Math.abs(after[index][dimension]-before[index][dimension]),path+' '+width+' '+dimension).toBeLessThanOrEqual(1);
   }
  }
 }
});
