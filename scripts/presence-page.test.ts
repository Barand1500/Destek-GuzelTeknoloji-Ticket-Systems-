import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { presencePage } from '../frontend/src/router/presence-page.ts';

test('all declared workspace pages have a presence label', () => {
  const source = readFileSync(new URL('../frontend/src/main.tsx', import.meta.url), 'utf8');
  const routes = [...source.matchAll(/path="(\/(?:admin|agent|customer)\/[^\"]+)"/g)];
  assert.ok(routes.length > 50);
  for (const [, route] of routes) {
    const pathname = route.replace(/:[^/]+/g, 'example');
    assert.notEqual(presencePage(pathname), 'Uygulamada', route);
  }
});

test('specific pages and nested conversation routes use distinct names', () => {
  for (const role of ['admin', 'agent']) {
    for (const [route, label] of [
      ['users', 'Personeller'], ['roles', 'Yetki Rolleri'], ['websites', 'Projeler'],
      ['reports', 'Raporlar'], ['files', 'Dosyalar'], ['calendar', 'Takvim'],
      ['profile', 'Profil'], ['surveys', 'Anketler'], ['staff-presence', 'Personel Etkinliği'],
      ['settings/payments', 'Ödeme Ayarları'], ['settings/currencies', 'Para Birimleri'],
      ['tags/skills', 'Personel Yetenekleri'], ['conversations/example', 'Talep üzerinde çalışıyor'],
      ['conversations/example/log', 'Talep İşlem Geçmişi'], ['guide/projects', 'Proje Rehberi'],
    ]) assert.equal(presencePage(`/${role}/${route}`), label);
  }
  assert.equal(presencePage('/customer/tickets/new'), 'Yeni Talep');
  assert.equal(presencePage('/customer/tickets/example/log'), 'Talep İşlem Geçmişi');
});

test('query-based sections update labels without exposing identifiers or search text', () => {
  for (const [route, query, label] of [
    ['tags', '?section=statuses', 'Kategoriler · Durumlar'],
    ['tags', '?section=priorities', 'Kategoriler · Öncelikler'],
    ['customers/example', '?section=agreements', 'Müşteri Anlaşmaları ve Kredileri'],
    ['customers/example', '?section=company&companySection=history', 'Müşteri Kredi Hareketleri'],
    ['customers/example', '?section=people', 'Müşteri Kişileri'],
    ['customers/example', '?section=conversations', 'Müşteri Görüşmeleri'],
    ['customers/example', '?section=request', 'Müşteri Adına Talep Açma'],
    ['credit-sales', '?view=orders', 'Kredi Siparişleri'],
    ['credit-sales', '?view=subscriptions', 'Kredi Abonelikleri'],
    ['saved-replies', '?tab=templates', 'Duyuru Şablonları'],
  ]) assert.equal(presencePage(`/admin/${route}`, query), label);
  assert.equal(presencePage('/admin/tags', '?search=private&section=unknown'), 'Kategoriler · Etiketler');
  assert.equal(presencePage('/admin/unknown'), 'Uygulamada');
});
