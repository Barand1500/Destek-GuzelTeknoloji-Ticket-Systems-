import { test, expect, type Page } from '@playwright/test';

const context = { ticketNumber: '#TK-00142', subject: 'Bağlantı desteği', staffName: 'Ece Kaya', expiresAt: '2099-12-12T20:59:59Z' };
async function defaults(page: Page, user: unknown = null) {
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ status: user ? 200 : 401, json: { success: !!user, data: { user, accessToken: 'test' } } });
    return route.fulfill({ json: { success: true, data: [], pagination: { page: 1, totalPages: 1, total: 0, limit: 15 } } });
  });
}

test('public production route submits once with an isolated guest request and reloads expired conflicts', async ({ page }) => {
  await defaults(page);
  let state = 'ready'; let posts = 0;
  await page.route('**/api/v1/public/feedback/secret-link', async route => {
    expect(route.request().headers().authorization).toBeUndefined();
    if (route.request().method() === 'POST') {
      posts++;
      expect(route.request().postDataJSON()).toEqual({ rating: 5, comment: 'Teşekkürler' });
      state = 'submitted';
    }
    return route.fulfill({ json: { success: true, data: { state, context } } });
  });
  await page.goto('/degerlendir/secret-link');
  await expect(page.getByRole('heading', { name: 'Desteğimizi değerlendirin' })).toBeVisible();
  await page.screenshot({ path: '.local/personnel-feedback-public-desktop.png', fullPage: true });
  await page.getByRole('radio', { name: /5 yıldız/ }).check();
  await page.getByLabel('Yorumunuz (isteğe bağlı)').fill('Teşekkürler');
  await page.getByRole('button', { name: 'Değerlendirmeyi Gönder' }).click();
  await expect(page.getByRole('heading', { name: /teşekkür ederiz/ })).toBeVisible();
  expect(posts).toBe(1);
  expect(await page.locator('body').innerText()).not.toContain('secret-link');
  state = 'ready';
  await page.route('**/api/v1/public/feedback/expired-link', async route => {
    if (route.request().method() === 'POST') { state = 'expired'; return route.fulfill({ status: 410, json: { error: { message: 'Internal confidential detail' } } }); }
    return route.fulfill({ json: { success: true, data: { state, context } } });
  });
  await page.goto('/degerlendir/expired-link');
  await page.getByRole('radio', { name: /4 yıldız/ }).check();
  await page.getByRole('button', { name: 'Değerlendirmeyi Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Değerlendirme süresi doldu.' })).toBeVisible();
  await expect(page.getByText('Internal confidential detail')).toHaveCount(0);
});

test('public link handles conflict and terminal states on narrow screens in both themes', async ({ page }) => {
  await defaults(page);
  let state = 'ready';
  await page.route('**/api/v1/public/feedback/state-link', route => {
    if (route.request().method() === 'POST') { state = 'submitted'; return route.fulfill({ status: 409, json: { error: { message: 'Private server text' } } }); }
    return route.fulfill({ json: { success: true, data: { state, context } } });
  });
  await page.goto('/degerlendir/state-link');
  await page.getByRole('radio', { name: /3 yıldız/ }).check();
  await page.getByRole('button', { name: 'Değerlendirmeyi Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Bu talep için değerlendirme alındı.' })).toBeVisible();
  await expect(page.getByText('Private server text')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 812 });
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    for (const nextState of ['ready', 'submitted', 'expired', 'reopened', 'unavailable']) {
      state = nextState;
      await page.reload();
      await expect(page.locator('.ticket-rating-card')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await expect(page.getByRole('button', { name: 'Değerlendirmeyi Gönder' })).toHaveCount(nextState === 'ready' ? 1 : 0);
      if (nextState === 'ready') await page.screenshot({ path: `.local/personnel-feedback-public-${theme}-mobile.png`, fullPage: true });
    }
  }
});

test('late responses from an old public link cannot replace the current ticket and malformed payloads stay unavailable', async ({ page }) => {
  await defaults(page);
  let releaseOld: (() => void) | undefined;
  let markDelivered: (() => void) | undefined;
  const delivered = new Promise<void>(resolve => { markDelivered = resolve; });
  await page.route('**/api/v1/public/feedback/old-link', async route => {
    await new Promise<void>(resolve => { releaseOld = resolve; });
    await route.fulfill({ json: { success: true, data: { state: 'ready', context: { ...context, subject: 'Eski talep' } } } });
    markDelivered?.();
  });
  await page.route('**/api/v1/public/feedback/current-link', route => route.fulfill({ json: { success: true, data: { state: 'ready', context: { ...context, subject: 'Yeni talep' } } } }));
  await page.route('**/api/v1/public/feedback/broken-link', route => route.fulfill({ json: { success: true, data: { state: 'ready', context: { subject: 'Geçersiz' } } } }));
  await page.goto('/degerlendir/old-link');
  await expect.poll(() => Boolean(releaseOld)).toBe(true);
  await page.evaluate(() => { history.pushState({}, '', '/degerlendir/current-link'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByText('Yeni talep', { exact: true })).toBeVisible();
  releaseOld?.();
  await delivered;
  await expect(page.getByText('Yeni talep', { exact: true })).toBeVisible();
  await expect(page.getByText('Eski talep', { exact: true })).toHaveCount(0);
  await page.goto('/degerlendir/broken-link');
  await expect(page.getByRole('heading', { name: 'Değerlendirme bağlantısı kullanılamıyor.' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
});

for (const eligibility of ['owner', 'missing', 'other', 'open', 'staff']) test(`authenticated panel eligibility: ${eligibility}`, async ({ page }) => {
  const user = { id: 'customer', name: 'Müşteri', role: eligibility === 'staff' ? 'ADMIN' : 'CUSTOMER', email: 'test@example.test' };
  await defaults(page, user);
  let requests = 0;
  await page.route('**/api/v1/conversations/ticket', route => route.fulfill({ json: { success: true, data: { id: 'ticket', number: 142, subject: 'Bağlantı desteği', customerId: eligibility === 'other' ? 'other' : user.id, customer: { id: 'customer', name: 'Müşteri' }, department: { id: 'dep', name: 'Destek' }, channel: 'TICKET', status: eligibility === 'open' ? 'OPEN' : 'RESOLVED', priority: 'NORMAL', tags: [], assignees: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } } }));
  await page.route('**/api/v1/feedback/conversations/ticket', route => { requests++; return route.fulfill({ json: { success: true, data: eligibility === 'missing' ? { state: 'unavailable' } : { state: 'submitted', context, answer: { rating: 4, comment: 'Hızlı destek' } } } }); });
  await page.goto(eligibility === 'staff' ? '/admin/conversations/ticket' : '/customer/tickets/ticket');
  await expect(page.getByRole('heading', { name: 'Bağlantı desteği' })).toBeVisible();
  if (eligibility === 'owner') { await expect(page.locator('.message-list .ticket-rating-inline').getByText('4 / 5 yıldız')).toBeVisible(); await expect(page.getByText('Hızlı destek')).toBeVisible(); expect(requests).toBe(1); }
  else if (eligibility === 'missing') { await expect.poll(() => requests).toBe(1); await expect(page.locator('.ticket-rating-inline')).toHaveCount(0); await expect(page.getByText('Değerlendirme bağlantısı kullanılamıyor.')).toHaveCount(0); }
  else { await expect(page.locator('.ticket-rating-inline')).toHaveCount(0); expect(requests).toBe(0); }
});

test('form tracking shows one rating inside the conversation without staff credentials', async ({ page }) => {
  await defaults(page);
  const token = 'a'.repeat(64);
  let state = 'ready', posts = 0;
  await page.route('**/api/v1/public/form/conversation?*', route => route.fulfill({ json: { success: true, data: { number: 142, subject: 'Form desteği', status: 'Çözüldü', closed: false, feedbackAvailable: true, messages: [], hasMore: false, direction: 'latest' } } }));
  await page.route('**/api/v1/public/form/conversation', route => route.fulfill({ json: { success: true, data: { number: 142, subject: 'Form desteği', status: 'Çözüldü', closed: false, feedbackAvailable: true, messages: [], hasMore: false, direction: 'latest' } } }));
  await page.route('**/api/v1/public/form/conversation/feedback', route => {
    expect(route.request().headers()['x-form-token']).toBe(token);
    expect(route.request().headers().authorization).toBeUndefined();
    if (route.request().method() === 'POST') { posts++; state = 'submitted'; }
    return route.fulfill({ json: { success: true, data: { state, context, ...(state === 'submitted' ? { answer: { rating: 4, comment: '' } } : {}) } } });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/form/talep#${token}`);
  const rating = page.locator('.form-thread .ticket-rating-inline');
  await expect(rating.getByRole('radio')).toHaveCount(5);
  const ratingBox = (await rating.boundingBox())!;
  expect(ratingBox.height).toBeLessThan(460);
  expect(ratingBox.width).toBeLessThanOrEqual(440);
  await page.screenshot({ path: '.local/form-feedback-compact-mobile.png', fullPage: true });
  await rating.getByRole('radio', { name: /4 yıldız/ }).check();
  await rating.getByRole('button', { name: 'Değerlendirmeyi Gönder' }).click();
  await expect(rating.getByText('4 / 5 yıldız')).toBeVisible();
  await expect(rating.getByRole('radio')).toHaveCount(0);
  expect(posts).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: '.local/form-feedback-mobile.png', fullPage: true });
});

test('feedback reports filter, paginate, exclude and fit mobile in both themes', async ({ page }) => {
  await defaults(page, { id: 'admin', role: 'ADMIN', name: 'Admin' });
  const requests: URL[] = [];
  const staff = [{ id: 'ece', name: 'Ece Kaya', email: null, departmentIds: [], assigned: 1, resolved: 1, statuses: { RESOLVED: 1 }, firstResponseMinutes: null }];
  await page.route('**/api/v1/reports?*', route => route.fulfill({ json: { success: true, data: { total: 1, statuses: { RESOLVED: 1 }, priorities: { NORMAL: 1 }, departments: [], staff, daily: [], firstResponseMinutes: null, resolutionMinutes: null } } }));
  let excluded = false;
  let deliveryStatus = 'NOT_AVAILABLE';
  await page.route('**/api/v1/feedback/reports**', async route => {
    if (route.request().method() === 'PATCH') { expect(route.request().postDataJSON().reason).toBe('Yanlış kayıt için hariç tutuldu'); excluded = true; return route.fulfill({ json: { success: true } }); }
    const url = new URL(route.request().url()); requests.push(url);
    const limit = Number(url.searchParams.get('limit') ?? 15);
    return route.fulfill({ json: { success: true, data: { rows: [{ id: 'vote', createdAt: '2026-12-01T12:00:00Z', submittedAt: '2026-12-01T12:00:00Z', expiresAt: context.expiresAt, rating: 5, comment: 'Çok iyi destek', excludedAt: excluded ? '2026-12-02' : null, excludedReason: excluded ? 'Yanlış kayıt için hariç tutuldu' : null, staff: staff[0], customer: { id: 'customer', name: 'Örnek Müşteri' }, conversation: { id: 'ticket', number: 142, subject: context.subject }, delivery: { channel: 'EMAIL', status: deliveryStatus, lastError: 'SMTP yapılandırılmamış [bağlantı gizlendi]' } }], staff: [{ ...staff[0], count: 5, average: 4.2, distribution: { '5': 2, '4': 2, '3': 1 } }], summary: { count: 1, average: 5 } }, pagination: { page: Number(url.searchParams.get('page') ?? 1), total: 31, totalPages: Math.ceil(31 / limit), limit } } });
  });
  await page.goto('/admin/reports');
  await page.getByRole('tab', { name: 'Değerlendirmeler' }).click();
  const panel = page.getByRole('region', { name: 'Personel Değerlendirmeleri' });
  await expect(panel.getByText('Çok iyi destek')).toBeVisible();
  const distribution = panel.getByLabel('Puan dağılımı');
  await expect(distribution.getByLabel('5 yıldız: 2', { exact: true })).toBeVisible();
  await expect(distribution.getByLabel('Ortalama puan: 4,2 / 5', { exact: true })).toHaveText('Toplam: 4,2 / 5');
  await expect(distribution.getByLabel('Toplam değerlendirme: 5', { exact: true })).toHaveText('Değerlendirme: 5');
  await expect(panel.getByText(/Puan, talep çözüldüğünde/)).toHaveCount(0);
  await expect(panel.getByText(/Sınırlı veri/)).toHaveCount(0);
  const headingBox = (await panel.getByRole('heading', { name: 'Değerlendirmeler', exact: true }).boundingBox())!;
  const distributionBox = (await distribution.boundingBox())!;
  expect(distributionBox.x).toBeGreaterThan(headingBox.x + headingBox.width);
  expect(Math.abs(distributionBox.y - headingBox.y)).toBeLessThan(10);
  await expect(panel.getByRole('link', { name: '#TK-00142' })).toHaveAttribute('href', '/admin/conversations/ticket');
  await expect(panel.getByText('SMTP yapılandırılmamış [bağlantı gizlendi]')).toBeVisible();
  await expect(panel.locator('td[data-label="Gönderim"]')).toContainText('EMAIL · Gönderim yok');
  for (const status of ['SENT', 'DELIVERED', 'FAILED']) {
    deliveryStatus = status;
    await page.getByRole('tab', { name: 'Değerlendirmeler' }).click();
    await page.reload();
    await page.getByRole('tab', { name: 'Değerlendirmeler' }).click();
    const delivery = panel.locator('td[data-label="Gönderim"]');
    if (status === 'FAILED') await expect(delivery).toContainText('EMAIL · Gönderilemedi');
    else {
      await expect(delivery).toContainText('EMAIL');
      await expect(delivery).not.toContainText('Gönderildi');
      await expect(delivery).not.toContainText('Teslim edildi');
    }
  }
  const filters = panel.locator('.feedback-report-filters');
  const searchBox = (await filters.locator('.feedback-search').boundingBox())!;
  await expect(panel.getByRole('searchbox', { name: 'Ara', exact: true })).toBeVisible();
  const personBox = (await filters.locator('.styled-dropdown').nth(0).boundingBox())!;
  const scoreBox = (await filters.locator('.styled-dropdown').nth(1).boundingBox())!;
  const limitBox = (await filters.locator('.styled-dropdown').nth(2).boundingBox())!;
  expect(searchBox.x).toBeLessThan(personBox.x);
  expect(searchBox.width).toBeGreaterThanOrEqual(380);
  expect(personBox.width).toBeLessThanOrEqual(220);
  expect(scoreBox.width).toBeLessThanOrEqual(150);
  expect(limitBox.width).toBeLessThanOrEqual(140);
  for (const box of [personBox, scoreBox, limitBox]) {
    expect(Math.abs(box.y - searchBox.y)).toBeLessThan(2);
    expect(Math.abs(box.height - searchBox.height)).toBeLessThan(2);
  }
  await page.screenshot({ path: '.local/personnel-feedback-report-desktop.png', fullPage: true });
  await panel.getByRole('button', { name: 'Sonraki', exact: true }).click();
  await expect.poll(() => requests.filter(url => url.searchParams.has('page')).at(-1)?.searchParams.get('page')).toBe('2');
  deliveryStatus = 'PROCESSING';
  await panel.getByRole('button', { name: 'Değerlendirme Puanı', exact: true }).click();
  await page.getByRole('option', { name: '5 yıldız', exact: true }).click();
  await expect.poll(() => requests.at(-1)?.searchParams.get('rating')).toBe('5');
  await expect(panel.locator('td[data-label="Gönderim"]')).toContainText('EMAIL · Gönderiliyor');
  expect(requests.at(-1)?.searchParams.get('page')).toBe('1');
  deliveryStatus = 'CANCELLED';
  await panel.getByRole('button', { name: 'Değerlendirme Personeli', exact: true }).click();
  await page.getByRole('option', { name: 'Ece Kaya', exact: true }).click();
  await panel.getByRole('searchbox', { name: 'Ara', exact: true }).fill('Örnek');
  await expect.poll(() => requests.at(-1)?.searchParams.get('search')).toBe('Örnek');
  expect(requests.at(-1)?.searchParams.get('staffId')).toBe('ece');
  await expect(panel.locator('td[data-label="Gönderim"]')).toContainText('EMAIL · İptal edildi');
  await panel.getByRole('button', { name: 'Değerlendirme Kayıt Sayısı', exact: true }).click();
  await page.getByRole('option', { name: '20', exact: true }).click();
  await expect.poll(() => requests.at(-1)?.searchParams.get('limit')).toBe('20');
  await panel.getByRole('button', { name: 'Hariç Tut', exact: true }).click();
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(viewport);
    const dialogBox = (await page.getByRole('dialog').boundingBox())!;
    expect(Math.abs(dialogBox.x + dialogBox.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(dialogBox.y + dialogBox.height / 2 - viewport.height / 2)).toBeLessThan(2);
    expect(dialogBox.width).toBeLessThanOrEqual(viewport.width - 32);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel('Gerekçe (en az 10 karakter)').fill('Yanlış kayıt için hariç tutuldu');
  await page.getByRole('dialog').getByRole('button', { name: 'Hariç Tut', exact: true }).click();
  await expect(panel.getByText('Hariç tutuldu', { exact: true })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    const surface = await panel.evaluate(element => getComputedStyle(element).backgroundColor);
    await expect(filters.locator('.feedback-search > .field-label')).toHaveCSS('background-color', surface);
    await expect(panel.getByRole('searchbox', { name: 'Ara', exact: true })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(panel.getByRole('searchbox', { name: 'Ara', exact: true })).toHaveCSS('border-top-width', '0px');
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileSearch = (await filters.locator('.feedback-search').boundingBox())!;
    const mobilePerson = (await filters.locator('.styled-dropdown').nth(0).boundingBox())!;
    expect(mobileSearch.y + mobileSearch.height).toBeLessThan(mobilePerson.y);
    await panel.getByRole('button', { name: /Detaylar/ }).click();
    await expect(panel.getByText('Çok iyi destek')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `.local/personnel-feedback-report-${theme}-mobile.png`, fullPage: true });
    await panel.getByRole('button', { name: /Detaylar/ }).click();
  }
});
