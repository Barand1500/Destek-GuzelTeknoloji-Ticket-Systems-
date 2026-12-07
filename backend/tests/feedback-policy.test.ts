import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedbackConversationChannel, feedbackRecipient, feedbackState, feedbackAnswerSchema, feedbackTokenHash } from '../src/services/feedback-policy.js';

test('only form and panel use conversation feedback; phone and external channels keep outbound delivery', () => {
  assert.equal(feedbackConversationChannel('FORM', 'FORM'), 'FORM');
  assert.equal(feedbackConversationChannel('TICKET', 'TICKET'), 'PANEL');
  for (const source of ['PHONE', 'PHONE_SUPPORT']) assert.equal(feedbackConversationChannel('TICKET', source), null);
  for (const channel of ['EMAIL', 'SMS', 'WHATSAPP']) assert.equal(feedbackConversationChannel(channel, channel), null);
});

test('phone selects a mobile number, falls back only when mobile is missing', () => {
  assert.deepEqual(feedbackRecipient('TICKET', 'PHONE', { phone: '05321234567', email: 'customer@example.test' }), { channel: 'SMS', recipient: { phone: '05321234567' } });
  assert.deepEqual(feedbackRecipient('TICKET', 'PHONE', { phone: '02121234567', email: 'customer@example.test' }), { channel: 'EMAIL', recipient: { email: 'customer@example.test' } });
  assert.equal(feedbackRecipient('TICKET', 'PHONE', {}), null);
});

test('channel recipient never switches SMS or WhatsApp to email and form uses form contact', () => {
  assert.equal(feedbackRecipient('SMS', 'SMS', { email: 'customer@example.test' }), null);
  assert.deepEqual(feedbackRecipient('WHATSAPP', 'WHATSAPP', { phone: '+905321234567' }), { channel: 'WHATSAPP', recipient: { phone: '+905321234567' } });
  assert.deepEqual(feedbackRecipient('FORM', 'FORM', { email: 'generic@example.test' }, { email: 'sender@example.test' }), { channel: 'EMAIL', recipient: { email: 'sender@example.test' } });
});

test('submitted is immutable, reopened is paused, expiry is exact', () => {
  const expiresAt = new Date('2026-12-12T12:00:00Z');
  const now = new Date('2026-12-12T11:59:59Z');
  const row = { rating: null, expiresAt, conversation: { status: 'RESOLVED', deletedAt: null }, customer: { isActive: true, deletedAt: null } };
  assert.equal(feedbackState(row, now), 'ready');
  assert.equal(feedbackState({ ...row, conversation: { ...row.conversation, status: 'OPEN' } }, now), 'reopened');
  assert.equal(feedbackState(row, expiresAt), 'expired');
  assert.equal(feedbackState({ ...row, rating: 4 }, expiresAt), 'submitted');
  assert.equal(feedbackState({ ...row, customer: { isActive: false, deletedAt: null } }, now), 'unavailable');
  assert.equal(feedbackState(null, now), 'unavailable');
});

test('answers reject invalid score, oversized comments and target overrides; token is hashed', () => {
  for (const rating of [0, 6, 1.5, '5']) assert.equal(feedbackAnswerSchema.safeParse({ rating }).success, false);
  assert.equal(feedbackAnswerSchema.safeParse({ rating: 5, staffId: 'other' }).success, false);
  assert.equal(feedbackAnswerSchema.safeParse({ rating: 5, comment: 'x'.repeat(2001) }).success, false);
  assert.deepEqual(feedbackAnswerSchema.parse({ rating: 5, comment: '  İyi destek  ' }), { rating: 5, comment: 'İyi destek' });
  assert.equal(feedbackTokenHash('a'.repeat(43)).length, 64);
  assert.notEqual(feedbackTokenHash('a'.repeat(43)), 'a'.repeat(43));
});
