import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityActionLabel, activityValueLabel, richDescriptionFor } from '../../frontend/src/features/management/activity-log-format.ts';

const base = { id: 'log', createdAt: '2026-10-07' };
test('old and new log descriptions show readable IDN addresses and successful email context is not an error', () => {
  const email = 'baran@xn--gzelteknoloji-wob.com';
  const sent = richDescriptionFor({ ...base, action: 'conversation.email_sent', metadata: { recipient: email, reason: 'Talep kanal mesajı' } });
  assert.equal(sent, 'Alıcı: baran@güzelteknoloji.com · İşlem: Talep kanal mesajı');
  assert.ok(!sent.includes('xn--'));
  assert.ok(!sent.includes('Hata:'));
  const changed = richDescriptionFor({ ...base, action: 'customer.updated', metadata: { email, changes: { email: { from: email, to: 'baran@guzelteknoloji.com' } } } });
  assert.ok(changed.includes('baran@güzelteknoloji.com → baran@guzelteknoloji.com'));
  assert.ok(!changed.includes('xn--'));
  const failed = richDescriptionFor({ ...base, action: 'conversation.email_failed', metadata: { recipient: email, reason: 'SMTP 550' } });
  assert.ok(failed.includes('Hata: SMTP 550'));
  const refund = richDescriptionFor({ ...base, action: 'credit_payment.refund_requested', metadata: { reason: 'Lütfen iade talep ediyorum' } });
  assert.ok(refund.includes('İade talebi nedeni: Lütfen iade talep ediyorum'));
  assert.ok(!refund.includes('Hata:'));
});
test('roles, statuses and channels have readable values', () => {
  assert.equal(activityValueLabel('ADMIN'), 'Yönetici');
  assert.equal(activityValueLabel('OPEN'), 'Açık');
  assert.equal(activityValueLabel('WHATSAPP'), 'WhatsApp');
  assert.equal(activityActionLabel('conversation.channel_reply_failed', { channel: 'SMS' }), 'SMS gönderilemedi');
  assert.equal(activityActionLabel('conversation.channel_reply_failed', { channel: 'WHATSAPP' }), 'WhatsApp mesajı gönderilemedi');
  assert.equal(activityValueLabel(['EMAIL', 'SMS']), 'E-Posta, SMS');
});
test('channel send failures explain which provider failed and preserve the provider reason', () => {
  const sms = richDescriptionFor({ ...base, action: 'conversation.channel_reply_failed', metadata: {
    channel: 'SMS', reason: 'Geçersiz SMS başlığı', subject: 'Arıza bildirimi', number: 53,
  } });
  assert.equal(sms, 'SMS gönderimi başarısız oldu. Netgsm yanıtı: Geçersiz SMS başlığı Konu: Arıza bildirimi · Talep no: #TK-00053');

  const whatsapp = richDescriptionFor({ ...base, action: 'conversation.channel_reply_failed', metadata: {
    channel: 'WHATSAPP', reason: 'Geçersiz erişim belirteci',
  } });
  assert.equal(whatsapp, 'WhatsApp gönderimi başarısız oldu. Meta/WhatsApp yanıtı: Geçersiz erişim belirteci');
});
test('technical action codes render in Turkish, including old logs', () => {
  assert.equal(activityActionLabel('profile.updated'), 'Profil bilgileri güncellendi');
  assert.equal(activityActionLabel('survey.created'), 'Anket oluşturuldu');
  assert.equal(activityActionLabel('conversation.whatsapp_received'), 'WhatsApp mesajı alındı');
  assert.equal(richDescriptionFor({ ...base, action: 'profile.updated' }), 'Profil bilgileri güncellendi.');
  assert.equal(activityActionLabel('new.unknown_event'), 'Sistem işlemi');
});
test('survey descriptions show recipient counts and readable channels', () => {
  const text = richDescriptionFor({ ...base, action: 'survey.created', metadata: { recipientCount: 2, channels: ['NOTIFICATION', 'EMAIL'] } });
  assert.equal(text, 'Alıcı sayısı: 2 · Kanallar: Sistem bildirimi, E-Posta');
});
test('changed fields are translated and credentials are excluded', () => {
  const text = richDescriptionFor({ ...base, action: 'profile.updated', metadata: {
    fields: ['name', 'phone', 'password'], changes: { isActive: { from: false, to: true }, password: { from: 'secret-one', to: 'secret-two' } },
  } });
  assert.equal(text, 'Güncellenen alanlar: Ad soyad, Telefon · Hesap durumu: Devre dışı → Etkin');
});

test('WhatsApp logs distinguish provider acceptance from delivery and show delivery error codes', () => {
  assert.equal(activityActionLabel('conversation.channel_reply_sent', { channel: 'WHATSAPP' }), 'WhatsApp gönderimi Meta tarafından kabul edildi');
  assert.equal(activityActionLabel('conversation.whatsapp_delivered'), 'WhatsApp mesajı teslim edildi');
  assert.equal(activityActionLabel('conversation.whatsapp_read'), 'WhatsApp mesajı okundu');
  const accepted = richDescriptionFor({ ...base, action: 'conversation.channel_reply_sent', metadata: { channel: 'WHATSAPP', providerMessageId: 'wamid.test', recipient: '905551234567' } });
  assert.match(accepted, /henüz doğrulanmadı/);
  assert.doesNotMatch(accepted, /wamid\.test|Sağlayıcı mesaj no/);
  const failed = richDescriptionFor({ ...base, action: 'conversation.whatsapp_failed', metadata: { channel: 'WHATSAPP', providerMessageId: 'wamid.test', reason: 'Kod: 131047 · Use template', number: 12 } });
  assert.match(failed, /teslim edilemedi.*131047.*Use template.*TK-00012/);
  assert.doesNotMatch(failed, /wamid\.test|Sağlayıcı mesaj no/);
  const delivered = richDescriptionFor({ ...base, action: 'conversation.whatsapp_delivered', metadata: { channel: 'WHATSAPP', providerMessageId: 'wamid.test', number: 12 } });
  assert.match(delivered, /teslim edildi.*TK-00012/);
  assert.doesNotMatch(delivered, /wamid\.test|Sağlayıcı mesaj no/);
});

test('payment and credit system actions have readable labels and descriptions', () => {
  assert.equal(activityActionLabel('credit_payment.reversal_requested', { kind: 'REFUND' } as never), 'İade işlemi başlatıldı');
  assert.equal(activityActionLabel('credit_payment.reversed', { kind: 'CANCEL' } as never), 'Ödeme iptali tamamlandı');
  assert.equal(activityActionLabel('payments.akbank_started'), 'Akbank ödemesi başlatıldı');
  assert.equal(activityActionLabel('agreement.created'), 'Anlaşma eklendi');
  const order = richDescriptionFor({ ...base, action: 'credit_order.created', metadata: { number: 31, total: '1.00', currency: 'TRY', credits: 100 } as never });
  assert.equal(order, 'Sipariş no: #31 · Tutar: 1,00 TRY · Kredi: 100');
  assert.ok(!order.includes('TK-'));
  const reversal = richDescriptionFor({ ...base, action: 'credit_payment.reversal_requested', metadata: { orderNumber: 28, kind: 'REFUND', amount: '0.50', currency: 'TRY', credits: 50, reason: 'yanlış aldım' } as never });
  assert.equal(reversal, 'İade bankaya iletildi · Sipariş no: #28 · Tutar: 0,50 TRY · Geri alınan kredi: 50 · Neden: yanlış aldım');
  const bank = richDescriptionFor({ ...base, action: 'credit_payment.bank_response', metadata: { orderNumber: 29, provider: 'akbank', outcome: 'PENDING', amount: '1.00', currency: 'TRY', bankResponseCode: 'VPS-1234', bankMessage: 'Islem reddedildi' } as never });
  assert.match(bank, /Banka kesin sonuç bildirmedi/);
  assert.match(bank, /Yanıt kodu: VPS-1234/);
  assert.match(bank, /Banka mesajı: Islem reddedildi/);
  assert.equal(richDescriptionFor({ ...base, action: 'subscription.stopped' }), 'Abonelik ve otomatik yenileme durduruldu.');
});
