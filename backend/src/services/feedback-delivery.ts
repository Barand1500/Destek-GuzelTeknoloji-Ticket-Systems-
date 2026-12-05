import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { canonicalPhone } from './inbound-phone-matching.js';

export type SealedFeedbackInvitation = { ciphertext: string; iv: string; tag: string };
const invitationKey = (secret: string) => createHash('sha256').update(`ticket-feedback-invitation:${secret}`).digest();
export function sealFeedbackInvitation(text: string, secret: string): SealedFeedbackInvitation {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', invitationKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}
export function openFeedbackInvitation(value: SealedFeedbackInvitation, secret: string) {
  try {
    const decipher = createDecipheriv('aes-256-gcm', invitationKey(secret), Buffer.from(value.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(value.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw Object.assign(new Error('Değerlendirme daveti çözülemedi. Sunucu şifreleme anahtarını kontrol edin.'), { code: 'INVALID_FEEDBACK_INVITATION' });
  }
}

/** Outbound receipts cannot extend the WhatsApp service window, and contacts cannot share a window. */
export async function feedbackWhatsappInboundAt(client: Pick<Prisma.TransactionClient, 'activityLog' | 'externalMessage'>, customerId: string, phone: string) {
  const logs = await client.activityLog.findMany({ where: { userId: customerId, action: 'conversation.whatsapp_received',
    metadata: { path: '$.senderPhone', equals: canonicalPhone(phone) },
  }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50, select: { metadata: true } });
  const ids = logs.flatMap(log => {
    const metadata = log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata) ? log.metadata : {};
    return typeof metadata.externalId === 'string' ? [metadata.externalId] : [];
  });
  if (!ids.length) return null;
  const result = await client.externalMessage.aggregate({ where: { provider: 'meta-whatsapp', channel: 'WHATSAPP', externalId: { in: ids }, conversation: { customerId } }, _max: { createdAt: true } });
  return result._max.createdAt;
}
