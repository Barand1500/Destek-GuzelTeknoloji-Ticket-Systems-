import { Prisma, type OutboundMessage } from '../generated/prisma/client.js';
import { emailSchema } from '../utils/email.js';
import { canonicalPhone } from './inbound-phone-matching.js';
import { feedbackState } from './feedback-policy.js';
import { creditChannelAvailability } from './credit-channel-readiness.js';
import type { OutboundPayload } from './outbound-queue.store.js';

type Failure = { code?: string; providerCode?: number };
export function definiteWhatsappFailure(error: Failure) {
  return ['WHATSAPP_WINDOW_EXPIRED', 'WHATSAPP_NOT_CONFIGURED', 'INVALID_WHATSAPP_RECIPIENT', 'INVALID_WHATSAPP_TEMPLATE'].includes(error.code ?? '')
    || [10, 100, 190, 200, 131026, 131047, 132000, 132001, 132005, 132007, 132012, 132015, 132016].includes(error.providerCode ?? -1);
}

export function feedbackFallbackRecipient(customer: { email?: string | null; phone?: string | null }, available: { email: boolean; sms: boolean }) {
  const email = emailSchema.safeParse(customer.email);
  if (available.email && email.success) return { channel: 'EMAIL' as const, recipient: { email: email.data } };
  if (available.sms && /^905\d{9}$/.test(canonicalPhone(customer.phone))) return { channel: 'SMS' as const, recipient: { phone: customer.phone! } };
  return null;
}

/** Reuse one durable job, not parallel invitations. An email job can never fall through to SMS. */
export async function moveFeedbackFromWhatsapp(tx: Prisma.TransactionClient, job: OutboundMessage, failure: Failure, guard: Prisma.OutboundMessageWhereInput) {
  const payload = job.payload as unknown as OutboundPayload;
  if (job.channel !== 'WHATSAPP' || !payload.feedbackId || !payload.feedbackInvitation || !job.conversationId || !definiteWhatsappFailure(failure)) return false;
  await tx.$queryRaw(Prisma.sql`SELECT id FROM Conversation WHERE id = ${job.conversationId} FOR UPDATE`);
  const feedback = await tx.ticketFeedback.findUnique({ where: { id: payload.feedbackId }, include: {
    conversation: { select: { status: true, deletedAt: true } }, customer: { select: { isActive: true, deletedAt: true, email: true, phone: true } },
  } });
  if (!feedback || feedback.deliveryJobId !== job.id || feedbackState(feedback) !== 'ready') return false;
  const availability = await creditChannelAvailability(tx);
  const next = feedbackFallbackRecipient(feedback.customer, {
    email: availability.some(item => item.channel === 'EMAIL' && item.available),
    sms: availability.some(item => item.channel === 'SMS' && item.available),
  });
  if (!next) return false;
  const { whatsappTemplate: _template, ...rest } = payload;
  const nextPayload: OutboundPayload = { ...rest, text: '', recipient: next.recipient };
  const reason = `WhatsApp gönderimi kesin olarak reddedildi (${failure.code ?? failure.providerCode}). ${next.channel === 'EMAIL' ? 'E-posta' : 'SMS'} kanalına geçildi.`;
  const saved = await tx.outboundMessage.updateMany({ where: { AND: [{ id: job.id, channel: 'WHATSAPP' }, guard] }, data: {
    channel: next.channel, payload: nextPayload as unknown as Prisma.InputJsonValue, status: 'PENDING', attempts: 0, availableAt: new Date(),
    providerMessageId: null, lastError: reason, leaseToken: null, leaseUntil: null,
  } });
  if (!saved.count) return false;
  await tx.ticketFeedback.update({ where: { id: feedback.id }, data: { deliveryChannel: next.channel } });
  if (job.userId) await tx.activityLog.create({ data: { userId: job.userId, entityId: job.conversationId, entityType: 'TicketFeedback', action: 'feedback.delivery_fallback',
    metadata: { feedbackId: feedback.id, outboundJobId: job.id, from: 'WHATSAPP', to: next.channel, reason },
  } });
  return true;
}
