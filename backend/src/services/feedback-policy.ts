import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalPhone } from './inbound-phone-matching.js';

export const feedbackLifetimeMs = 7 * 24 * 60 * 60 * 1000;
export const feedbackAnswerSchema = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).default('') }).strict();
export const feedbackTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const feedbackTokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
type Contact = { email?: string | null; phone?: string | null };
export const feedbackConversationChannel = (channel: string, source: string) => channel === 'FORM' ? 'FORM' : channel === 'TICKET' && !['PHONE_SUPPORT', 'PHONE'].includes(source) ? 'PANEL' : null;
export function feedbackRecipient(channel: string, source: string, customer: Contact, form?: Contact | null) {
  const contact = channel === 'FORM' && form ? form : customer;
  const phone = contact.phone?.trim();
  const email = contact.email?.trim();
  if (channel === 'SMS' || channel === 'WHATSAPP') return phone ? { channel: channel as 'SMS' | 'WHATSAPP', recipient: { phone } } : null;
  if (channel === 'TICKET' && ['PHONE_SUPPORT', 'PHONE'].includes(source)) {
    const normalized = canonicalPhone(phone);
    // Turkish mobile numbers must start with 5; known international numbers keep their country code.
    const mobile = normalized.startsWith('90') ? /^905\d{9}$/.test(normalized) : /^[1-9]\d{9,14}$/.test(normalized);
    if (phone && mobile) return { channel: 'SMS' as const, recipient: { phone } };
  }
  return email ? { channel: 'EMAIL' as const, recipient: { email } } : null;
}

type Availability = {
  rating: number | null; expiresAt: Date;
  conversation: { status: string; deletedAt: Date | null };
  customer: { isActive: boolean; deletedAt: Date | null };
};
export function feedbackState(row: Availability | null, now = new Date()) {
  if (!row || row.conversation.deletedAt || row.customer.deletedAt || !row.customer.isActive) return 'unavailable' as const;
  if (row.rating !== null) return 'submitted' as const;
  if (row.expiresAt <= now) return 'expired' as const;
  if (!['RESOLVED', 'CLOSED'].includes(row.conversation.status)) return 'reopened' as const;
  return 'ready' as const;
}
