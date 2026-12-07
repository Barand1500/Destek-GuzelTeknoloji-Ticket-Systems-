import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ status: 401, json: { success: false } });
    return route.fulfill({ json: { success: true, data: { enabled: false, valid: true } } });
  });
});

test('rating needs a keyboard-selected score and an explicit submit', async ({ page }) => {
  await page.goto('/degerlendir/onizleme');
  await expect(page.getByText('Önizleme · Gerçek değerlendirme kaydedilmez.')).toBeVisible();
  const send = page.getByRole('button', { name: 'Değerlendirmeyi Gönder', exact: true });
  await expect(send).toBeDisabled();
  const score = page.getByRole('radio', { name: '4 yıldız · Memnun kaldım', exact: true });
  await score.focus();
  await page.keyboard.press('Space');
  await expect(score).toBeChecked();
  await expect(send).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Değerlendirmeniz için teşekkür ederiz.' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Yorumunuz (isteğe bağlı)' }).fill('Sorunumu hızlıca çözdü.');
  await send.click();
  await expect(page.getByRole('heading', { name: 'Değerlendirmeniz için teşekkür ederiz.' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('failed submission preserves the score and comment', async ({ page }) => {
  await page.goto('/degerlendir/onizleme?durum=gonderim-hatasi');
  await page.getByRole('radio', { name: '2 yıldız · Memnun kalmadım', exact: true }).check();
  const comment = page.getByRole('textbox', { name: 'Yorumunuz (isteğe bağlı)' });
  await comment.fill('Tekrar yardım gerekiyor.');
  await page.getByRole('button', { name: 'Değerlendirmeyi Gönder', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Değerlendirmeniz gönderilemedi.');
  await expect(comment).toHaveValue('Tekrar yardım gerekiyor.');
  await expect(page.getByRole('radio', { name: '2 yıldız · Memnun kalmadım', exact: true })).toBeChecked();
});

test('loading failure can retry and stars support arrow keys', async ({ page }) => {
  await page.goto('/degerlendir/onizleme?durum=hata');
  await page.getByRole('button', { name: 'Tekrar Dene', exact: true }).click();
  const first = page.getByRole('radio').first();
  await first.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: '2 yıldız · Memnun kalmadım', exact: true })).toBeChecked();
});

test('long subject and person names wrap on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/degerlendir/onizleme?durum=uzun');
  await expect(page.getByRole('heading', { name: 'Desteğimizi değerlendirin' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('pending submission prevents duplicate clicks', async ({ page }) => {
  await page.goto('/degerlendir/onizleme?durum=gonderiliyor');
  await page.getByRole('radio', { name: '5 yıldız · Çok memnun kaldım', exact: true }).check();
  await page.getByRole('button', { name: 'Değerlendirmeyi Gönder', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gönderiliyor…', exact: true })).toBeDisabled();
  await expect(page.getByRole('textbox')).toBeDisabled();
  await expect(page.getByRole('radio').first()).toBeDisabled();
});

test('unavailable links never expose the rating form', async ({ page }) => {
  for (const [state, title] of [
    ['yanitlandi', 'Bu talep için değerlendirme alındı.'],
    ['suresi-doldu', 'Değerlendirme süresi doldu.'],
    ['yeniden-acildi', 'Talebiniz yeniden açıldı.'],
    ['gecersiz', 'Değerlendirme bağlantısı kullanılamıyor.'],
    ['yukleniyor', 'Değerlendirme yükleniyor…'],
    ['hata', 'Değerlendirme yüklenemedi.'],
  ]) {
    await page.goto(`/degerlendir/onizleme?durum=${state}`);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
  }
});

for (const theme of ['light', 'dark']) {
  test(`rating screen fits phones and desktop in ${theme}`, async ({ page }) => {
    await page.addInitScript(value => {
      localStorage.setItem('helpdesk-theme', value);
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/degerlendir/onizleme');
      await expect(page.getByRole('heading', { name: 'Desteğimizi değerlendirin' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const radio of await page.locator('.ticket-rating-star').all()) {
        const box = (await radio.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: `.local/ticket-rating-${theme}-${width}.png`, fullPage: true });
      await page.getByRole('radio', { name: '4 yıldız · Memnun kaldım', exact: true }).check();
      await page.getByRole('button', { name: 'Değerlendirmeyi Gönder', exact: true }).click();
      await expect(page.getByText('4 / 5 yıldız', { exact: true })).toBeVisible();
      const stars = page.locator('.ticket-rating-result-stars > svg');
      await expect(stars).toHaveCount(5);
      const boxes = await Promise.all((await stars.all()).map(star => star.boundingBox()));
      for (let index = 1; index < boxes.length; index++) {
        expect(Math.abs(boxes[index]!.y - boxes[0]!.y)).toBeLessThan(1);
        expect(boxes[index]!.x).toBeGreaterThan(boxes[index - 1]!.x);
      }
      await page.screenshot({ path: `.local/ticket-rating-result-${theme}-${width}.png`, fullPage: true });
    }
  });
}
