import { test, expect } from '@playwright/test';

test('mobile password and email-code login fields align inside their borders', async ({ page }) => {
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ status:401, json:{ message:'No session' } });
    return route.fulfill({ json:{ success:true, data:path.endsWith('/auth/security') ? { enabled:false } : [] } });
  });
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(theme => localStorage.setItem('helpdesk-theme', theme), theme);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height:950 });
      await page.goto('/auth');
      await page.addStyleTag({ content:'*,*::before,*::after{animation:none!important;transition:none!important}' });
      for (const emailCode of [false, true]) {
        if (emailCode) await page.getByRole('button', { name:'E-Posta ile Devam Et', exact:true }).click();
        await expect(page.locator('.auth-form input[name=email]')).toBeVisible();
        for (const label of await page.locator('.auth-form label:has(> .field-label)').all()) {
          const border = (await label.boundingBox())!;
          const field = (await label.locator('input').boundingBox())!;
          expect(border.height).toBe(40);
          expect(Math.abs(field.x - border.x - 11)).toBeLessThan(2);
          expect(Math.abs(field.y + field.height/2 - border.y - border.height/2)).toBeLessThan(2);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (width === 390) await page.screenshot({ path:`.local/auth-aligned-${emailCode ? 'email' : 'password'}-${theme}.png`, fullPage:true });
      }
    }
  }
});
test('Customer email code opens the portal and allows password setup without announcements', async ({ page }) => {
  let loggedIn = false;
  let profileWrite: any;
  const user = { id: 'customer', name: 'Kod Müşterisi', email: 'customer@xn--gzelteknoloji-wob.com', phone: '5301234567', role: 'CUSTOMER' };
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const send = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path === '/auth/refresh') return loggedIn ? send({ accessToken: 'test', user }) : route.fulfill({ status: 401, json: { message: 'Oturum yok' } });
    if (path === '/auth/security') return send({ enabled: false });
    if (path === '/auth/customer-email') return send({ challengeId: 'challenge', message: 'Kayıtlı adresinize kod gönderildi.' });
    if (path === '/auth/customer-email/verify') {
      if (route.request().postDataJSON().code !== '123456') return route.fulfill({ status: 400, json: { error: { message: 'Kod geçersiz veya süresi dolmuş.' } } });
      loggedIn = true; return send({ accessToken: 'test', user });
    }
    if (path === '/profile') {
      if (route.request().method() === 'PATCH') profileWrite = route.request().postDataJSON();
      return send({ ...user, hasPassword:Boolean(profileWrite), canSetPasswordWithoutCurrent: !profileWrite });
    }
    if (path === '/staff-presence') return send({ staff: [], idleMinutes: 5 });
    if (path.includes('dashboard')) return send({ total: 0, unassigned: 0, conversationsToday: 0, statuses: {} });
    return send([]);
  });
  await page.goto('/auth');
  await page.getByRole('button', { name: 'E-Posta ile Devam Et', exact: true }).click();
  await page.locator('input[name=email]').fill(user.email);
  await page.getByRole('button', { name: 'Kod Gönder', exact: true }).click();
  await page.getByLabel('Doğrulama Kodu', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Kodu Doğrula ve Giriş Yap', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Kod geçersiz');
  await page.getByLabel('Doğrulama Kodu', { exact: true }).fill('123456');
  await page.getByRole('button', { name: 'Kodu Doğrula ve Giriş Yap', exact: true }).click();
  await expect(page).toHaveURL(/customer/);
  await expect(page.getByRole('button', { name: 'Duyurular', exact: true })).toHaveCount(0);
  await page.goto('/customer/profile');
  await expect(page.getByText(/E-posta koduyla doğrulandınız/)).toBeVisible();
  await expect(page.locator('input[name=currentPassword]')).toHaveCount(0);
  await page.locator('input[name=email]').fill('changed@example.test');
  await expect(page.locator('input[name=currentPassword]')).toBeVisible();
  await page.locator('input[name=email]').fill('customer@güzelteknoloji.com');
  await expect(page.locator('input[name=currentPassword]')).toHaveCount(0);
  await page.locator('input[name=password]').fill('new-password-123');
  await page.locator('input[name=passwordRepeat]').fill('new-password-123');
  await page.screenshot({ path: '.local/customer-email-profile.png', fullPage: true });
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect.poll(() => profileWrite?.password).toBe('new-password-123');
  expect(profileWrite.currentPassword).toBeUndefined();
  expect(profileWrite.email).toBeUndefined();
  await expect(page.locator('input[name=currentPassword]')).toBeVisible();
});

test('customer without a configured password never sees current password even without recent proof',async({page})=>{
 const user={id:'customer',name:'Kod Müşterisi',email:'customer@example.test',role:'CUSTOMER',hasPassword:false,canSetPasswordWithoutCurrent:false};
 await page.route('**/api/v1/**',route=>{const path=new URL(route.request().url()).pathname;return route.fulfill({json:{success:true,data:path.endsWith('/auth/refresh')?{accessToken:'test',user}:path.endsWith('/profile')?user:[]}});});
 await page.goto('/customer/profile');await expect(page.locator('input[name=password]')).toBeVisible();await expect(page.locator('input[name=currentPassword]')).toHaveCount(0);await expect(page.getByText('İlk şifrenizi oluşturmak için e-posta koduyla yeniden giriş yapın.',{exact:false})).toBeVisible();
});
