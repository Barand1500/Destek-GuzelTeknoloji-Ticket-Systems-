import { test, expect, type Page } from '@playwright/test';

async function mockConversation(page: Page, role: 'ADMIN' | 'CUSTOMER', status = 'OPEN') {
  const customer = { id: 'customer', role: 'CUSTOMER', name: 'Örnek Müşteri', company: 'Güzel Teknoloji', email: 'musteri@example.test', phone: '05412584474', extraPhones: '05329874568, 05446897788', extraEmails: 'ek@example.test' };
  const admin = { id: 'admin', role: 'ADMIN', name: 'Destek Personeli' };
  const user = role === 'ADMIN' ? admin : customer;
  const conversation = { id: 'mobile', number: 825, subject: 'Bağlantı desteği', channel: 'EMAIL', replyChannels: ['EMAIL'], status, priority: 'NORMAL', customer, customerId: customer.id, department: { id: 'department', name: 'Destek' }, tags: [], createdBy: admin, createdAt: '2026-11-18T06:18:15Z', creditCharge: { credits: 5 } };
  const messages = [
    { id: 'first', type: 'CUSTOMER_MESSAGE', body: 'Merhaba, yardım alabilir miyim?', author: customer, createdAt: conversation.createdAt, attachments: [] },
    { id: 'reply', type: 'AGENT_REPLY', body: 'Elbette, kontrol ediyorum.', author: admin, createdAt: '2026-11-18T06:20:00Z', attachments: [] },
    { id: 'long', type: 'CUSTOMER_MESSAGE', body: 'UzunBağlantıAdresi'.repeat(25), author: customer, createdAt: '2026-11-18T06:21:00Z', attachments: [{ id: 'file', originalName: 'Destek belgesi.pdf', mimeType: 'application/pdf', size: 1024 }] },
    ...(role === 'ADMIN' ? [{ id: 'note', type: 'INTERNAL_NOTE', body: 'Ekip için dahili not.', author: admin, createdAt: '2026-11-18T06:22:00Z', attachments: [] }] : []),
  ];
  const writes: string[] = [];
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname.replace('/api/v1', '');
    let data: unknown = [];
    if (request.method() !== 'GET' && path !== '/auth/refresh') writes.push(path);
    if (path === '/auth/refresh') data = { accessToken: 'test', user };
    if (path === '/public/license') data = { enabled: false, valid: true, status: 'DISABLED' };
    if (path === '/auth/security') data = { enabled: false };
    if (path === '/conversations/mobile') data = conversation;
    if (path === '/staff-presence') data = { staff: [], idleMinutes: 15 };
    if (path === '/communication-channels') data = { EMAIL: true, SMS: true, WHATSAPP: false, FORM: true };
    if (path === '/status-options') data = [{ id: 'open', code: 'OPEN', name: 'Açık' }, { id: 'closed', code: 'CLOSED', name: 'Kapalı' }];
    if (path === '/priority-options') data = [{ id: 'normal', code: 'NORMAL', name: 'Normal' }];
    if (path === '/conversations/mobile/messages') {
      if (request.method() === 'POST') {
        expect(request.postData()).toContain('Mobil yanıt');
        messages.push({ id: 'sent', type: role === 'ADMIN' ? 'AGENT_REPLY' : 'CUSTOMER_MESSAGE', body: 'Mobil yanıt', author: user, createdAt: '2026-11-18T06:23:00Z', attachments: [] });
        data = messages.at(-1);
      } else data = messages;
    }
    return route.fulfill({ json: { success: true, data, pagination: { page: 1, limit: 50, total: messages.length, totalPages: 1 } } });
  });
  return writes;
}

for (const role of ['ADMIN', 'CUSTOMER'] as const) for (const theme of ['dark', 'light']) {
  test(`compact conversation preserves details and replies for ${role} in ${theme}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    const writes = await mockConversation(page, role);
    const path = role === 'ADMIN' ? '/admin/conversations/mobile' : '/customer/tickets/mobile';
    for (const width of [320, 390, 640, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path);
      const summary = page.getByRole('region', { name: 'Müşteri Bilgileri', exact: true });
      await expect(page.locator('.message')).toHaveCount(role === 'ADMIN' ? 4 : 3);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      const toggle = summary.getByRole('button', { name: '#TK-00825', exact: true });
      if (width <= 640) {
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(summary.getByText('musteri@example.test', { exact: true })).toBeHidden();
        expect((await summary.boundingBox())!.height).toBeLessThan(58);
        await toggle.focus(); await page.keyboard.press('Space');
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(summary.getByText('musteri@example.test', { exact: true })).toBeVisible();
        await expect(summary).toContainText('ek@example.test');
        await expect(summary.locator('.ticket-mobile-context')).toContainText('Kullanılan kredi: 5');
        await toggle.click();
        const bubble = page.locator('.message-content').first();
        expect((await bubble.boundingBox())!.height).toBeLessThan(115);
        await expect(bubble.locator('.message-time-full')).toBeHidden();
        await expect(bubble.locator('.message-time-mobile')).toHaveText('09:18');
        expect(await page.locator('.message-list').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        const input = page.getByRole('textbox', { name: 'Yanıtınız', exact: true });
        expect((await input.boundingBox())!.height).toBeLessThanOrEqual(70);
        const replyTab = (await page.getByRole('button', { name: 'Yanıt Yaz', exact: true }).boundingBox())!;
        const channel = (await page.locator('.composer-channel-control').boundingBox())!;
        expect(channel.x).toBeGreaterThanOrEqual(replyTab.x + replyTab.width);
        expect(Math.abs(channel.y + channel.height / 2 - replyTab.y - replyTab.height / 2)).toBeLessThan(2);
        expect(await page.locator('.composer-tabs').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await page.getByRole('button', { name: 'Talep Bilgileri', exact: true }).click();
        await expect(page.locator('.ticket-properties > h2')).toBeHidden();
        await expect(page.locator('.ticket-properties .property-editor').first()).toBeVisible();
        if (width === 390) {
          await page.locator('.message-list').evaluate(el => { el.scrollTop = 0; });
          await page.getByRole('button', { name: 'Talep Bilgileri', exact: true }).click();
          const composer = (await page.locator('.composer').boundingBox())!;
          expect(composer.y + composer.height).toBeLessThanOrEqual(844);
          await page.screenshot({ path: `.local/conversation-${role}-${theme}.png`, fullPage: true });
        }
      } else {
        await expect(toggle).toBeHidden();
        await expect(summary.getByText('musteri@example.test', { exact: true })).toBeVisible();
        await expect(page.locator('.message-time-full').first()).toBeVisible();
        await expect(page.locator('.message > .avatar').first()).toBeVisible();
      }
    }
    expect(writes).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('textbox', { name: 'Yanıtınız', exact: true }).fill('Mobil yanıt');
    await page.getByRole('button', { name: 'Gönder', exact: true }).click();
    await expect(page.locator('.message-list').getByText('Mobil yanıt', { exact: true })).toBeVisible();
    expect(writes).toEqual(['/conversations/mobile/messages']);
    expect(errors).toEqual([]);
  });
}

test('closed mobile conversation keeps composer compact and disabled', async ({ page }) => {
  const writes = await mockConversation(page, 'ADMIN', 'CLOSED');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/conversations/mobile');
  const input = page.getByRole('textbox', { name: 'Yanıtınız', exact: true });
  await expect(input).toBeDisabled();
  await expect(input).toHaveAttribute('placeholder', 'Bu talep kapatıldı.');
  expect((await input.boundingBox())!.height).toBeLessThanOrEqual(48);
  await expect(page.getByRole('button', { name: 'Gönder', exact: true })).toBeDisabled();
  expect(writes).toEqual([]);
});

