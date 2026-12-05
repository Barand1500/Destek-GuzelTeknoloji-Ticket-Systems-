import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sealFeedbackInvitation, openFeedbackInvitation, feedbackWhatsappInboundAt } from '../src/services/feedback-delivery.js';

test('persistent invitation is encrypted, authenticated, and rejects a different key or tampering', () => {
  const text = 'Değerlendirin: https://example.test/degerlendir/sensitive-token';
  const secret = 'a'.repeat(40);
  const sealed = sealFeedbackInvitation(text, secret);
  assert.equal(JSON.stringify(sealed).includes('sensitive-token'), false);
  assert.equal(openFeedbackInvitation(sealed, secret), text);
  assert.throws(() => openFeedbackInvitation(sealed, 'b'.repeat(40)));
  assert.throws(() => openFeedbackInvitation({ ...sealed, tag: 'AA'.repeat(16) }, secret));
});

test('WhatsApp window is anchored to actual received events for the exact recipient', async () => {
  let logQuery: any, externalQuery: any;
  const now = new Date();
  const fake = {
    activityLog: { findMany: async (q: any) => { logQuery = q; return [{ metadata: { externalId: 'inbound-only' } }]; } },
    externalMessage: { aggregate: async (q: any) => { externalQuery = q; return { _max: { createdAt: now } }; } },
  };
  assert.equal(await feedbackWhatsappInboundAt(fake as any, 'customer', '+90 532 123 45 67'), now);
  assert.equal(logQuery.where.action, 'conversation.whatsapp_received');
  assert.equal(logQuery.where.metadata.equals, '905321234567');
  assert.deepEqual(externalQuery.where.externalId.in, ['inbound-only']);
  assert.equal(externalQuery.where.provider, 'meta-whatsapp');
  fake.activityLog.findMany = async () => [];
  assert.equal(await feedbackWhatsappInboundAt(fake as any, 'customer', '905321234567'), null);
});
