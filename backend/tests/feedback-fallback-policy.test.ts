import { test } from 'node:test';
import assert from 'node:assert/strict';
import { definiteWhatsappFailure, feedbackFallbackRecipient } from '../src/services/feedback-fallback.js';

test('fallback requires a definite WhatsApp rejection, not a timeout or exhausted retries', () => {
  for (const error of [{ code: 'WHATSAPP_WINDOW_EXPIRED' }, { code: 'WHATSAPP_NOT_CONFIGURED' }, { providerCode: 131047 }, { providerCode: 132001 }]) assert.equal(definiteWhatsappFailure(error), true);
  for (const error of [{ code: 'ETIMEDOUT' }, { code: 'ECONNRESET' }, { statusCode: 500 }, { statusCode: 429 }, { providerCode: 131000 }, {}]) assert.equal(definiteWhatsappFailure(error), false);
});

test('fallback selects exactly one configured channel, email before SMS', () => {
  const customer = { email: 'customer@example.test', phone: '05321234567' };
  assert.deepEqual(feedbackFallbackRecipient(customer, { email: true, sms: true }), { channel: 'EMAIL', recipient: { email: 'customer@example.test' } });
  assert.deepEqual(feedbackFallbackRecipient({ ...customer, email: null }, { email: true, sms: true }), { channel: 'SMS', recipient: { phone: '05321234567' } });
  assert.deepEqual(feedbackFallbackRecipient(customer, { email: false, sms: true }), { channel: 'SMS', recipient: { phone: '05321234567' } });
  assert.equal(feedbackFallbackRecipient(customer, { email: false, sms: false }), null);
  assert.equal(feedbackFallbackRecipient({ email: 'not-an-email', phone: '02121234567' }, { email: true, sms: true }), null);
});
