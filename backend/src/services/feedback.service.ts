import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '../config/db.js';
import { env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Actor } from '../types/express.js';
import { AppError } from '../utils/errors.js';
import { can, permissionScope } from './permissions.js';
import { visibility } from './conversations.service.js';
import { enqueueOutbound } from './outbound-queue.store.js';
import { publishChange } from './events.service.js';
import { feedbackAnswerSchema, feedbackConversationChannel, feedbackLifetimeMs, feedbackRecipient, feedbackState, feedbackTokenHash, feedbackTokenSchema } from './feedback-policy.js';
import { sealFeedbackInvitation } from './feedback-delivery.js';
import { ticketNumberSearch } from './conversation-search.js';

const feedbackInclude = {
  conversation: { select: { id: true, number: true, subject: true, status: true, deletedAt: true } },
  customer: { select: { isActive: true, deletedAt: true } },
} as const;
type FeedbackView = Prisma.TicketFeedbackGetPayload<{ include: typeof feedbackInclude }>;

function view(row: FeedbackView | null, owner = false) {
  const state = feedbackState(row);
  if (!row || state === 'unavailable') return { state };
  return {
    state,
    context: { ticketNumber: `#TK-${String(row.conversation.number).padStart(5, '0')}`, subject: row.conversation.subject, staffName: row.staffName, expiresAt: row.expiresAt.toISOString() },
    ...(owner && row.rating !== null ? { answer: { rating: row.rating, comment: row.comment } } : {}),
  };
}

type ResolvedConversation = { id: string; status: string; channel: string; source: string; customerId: string; assignedAgentId: string | null; number: number };
/** Called while updateConversation holds the conversation row lock. No provider calls in this transaction. */
export async function createFeedbackOnResolution(tx: Prisma.TransactionClient, actor: Actor, previousStatus: string, conversation: ResolvedConversation) {
  if (conversation.status !== 'RESOLVED' || previousStatus === 'RESOLVED' || !conversation.assignedAgentId) return;
  if (await tx.ticketFeedback.findUnique({ where: { conversationId: conversation.id }, select: { id: true } })) return;
  const customer = await tx.user.findUniqueOrThrow({ where: { id: conversation.customerId }, select: { role: true, accessRoleId: true, isActive: true, deletedAt: true, email: true, phone: true } });
  if (customer.role !== 'CUSTOMER' || customer.accessRoleId || !customer.isActive || customer.deletedAt || conversation.customerId === conversation.assignedAgentId) return;
  const staff = await tx.user.findUniqueOrThrow({ where: { id: conversation.assignedAgentId }, select: { name: true } });
  const token = randomBytes(32).toString('base64url');
  const created = await tx.ticketFeedback.create({ data: {
    conversationId: conversation.id, staffId: conversation.assignedAgentId, staffName: staff.name,
    customerId: conversation.customerId, tokenHash: feedbackTokenHash(token), expiresAt: new Date(Date.now() + feedbackLifetimeMs),
  } });
  const conversationChannel = feedbackConversationChannel(conversation.channel, conversation.source);
  if (conversationChannel) {
    await tx.ticketFeedback.update({ where: { id: created.id }, data: { deliveryChannel: conversationChannel } });
    return;
  }
  const form = conversation.channel === 'FORM' ? await tx.formRequest.findUnique({ where: { conversationId: conversation.id } }) : null;
  // Use the actual inbound sender when recorded, including alternate contact addresses.
  const inbound = ['EMAIL', 'SMS', 'WHATSAPP'].includes(conversation.channel) ? await tx.activityLog.findFirst({
    where: { entityId: conversation.id, userId: conversation.customerId, action: `conversation.${conversation.channel.toLowerCase()}_received` },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { metadata: true },
  }) : null;
  const metadata = inbound?.metadata && typeof inbound.metadata === 'object' && !Array.isArray(inbound.metadata) ? inbound.metadata : {};
  const contact = { ...customer,
    ...(typeof metadata.senderEmail === 'string' ? { email: metadata.senderEmail } : {}),
    ...(typeof metadata.senderPhone === 'string' ? { phone: metadata.senderPhone } : {}),
  };
  const delivery = feedbackRecipient(conversation.channel, conversation.source, contact, form);
  if (!delivery) {
    await tx.ticketFeedback.update({ where: { id: created.id }, data: { deliveryError: 'Gönderim için uygun müşteri iletişim bilgisi bulunamadı. Panelden değerlendirme yapılabilir.' } });
    return;
  }
  const link = new URL(`/degerlendir/${token}`, env.FRONTEND_URL).toString();
  const text = `#TK-${String(conversation.number).padStart(5, '0')} numaralı talebiniz çözüldü. ${staff.name} adlı personelimizin desteğini değerlendirin: ${link}\nBağlantı 7 gün geçerlidir. Her talep için bir değerlendirme yapılabilir.`;
  const template = delivery.channel === 'WHATSAPP' && env.WHATSAPP_FEEDBACK_TEMPLATE_NAME
    ? { name: env.WHATSAPP_FEEDBACK_TEMPLATE_NAME, language: env.WHATSAPP_FEEDBACK_TEMPLATE_LANGUAGE, parameters: [text] } : undefined;
  const job = await enqueueOutbound(delivery.channel, {
    recipient: delivery.recipient, text: '', subject: `Desteği değerlendirin (#TK-${String(conversation.number).padStart(5, '0')})`, reason: 'Personel değerlendirmesi',
    context: { conversationId: conversation.id, userId: actor.id },
    ...(template ? { whatsappTemplate: { ...template, parameters: [] } } : {}),
    feedbackInvitation: sealFeedbackInvitation(text, env.JWT_ACCESS_SECRET),
    feedbackId: created.id,
  }, tx, `feedback:${created.id}`);
  await tx.ticketFeedback.update({ where: { id: created.id }, data: { deliveryJobId: job.id, deliveryChannel: delivery.channel } });
}

export async function publicFeedback(token: string) {
  if (!feedbackTokenSchema.safeParse(token).success) return { state: 'unavailable' as const };
  return view(await db.ticketFeedback.findUnique({ where: { tokenHash: feedbackTokenHash(token) }, include: feedbackInclude }));
}

async function ownerConversation(actor: Actor, id: string) {
  if (actor.role !== 'CUSTOMER' || actor.accessRole) throw new AppError(403, 'FORBIDDEN', 'Değerlendirmeyi yalnızca talebin müşterisi yapabilir.');
  const conversation = await db.conversation.findFirst({ where: { id, customerId: actor.id, deletedAt: null, customer: { isActive: true, deletedAt: null } }, select: { id: true } });
  if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Talep bulunamadı.');
}

export async function customerFeedback(actor: Actor, id: string) {
  await ownerConversation(actor, id);
  return view(await db.ticketFeedback.findUnique({ where: { conversationId: id }, include: feedbackInclude }), true);
}

async function submitFeedback(where: Prisma.TicketFeedbackWhereUniqueInput, raw: unknown, ownerId?: string) {
  const answer = feedbackAnswerSchema.parse(raw);
  const lookup = await db.ticketFeedback.findUnique({ where, select: { id: true, conversationId: true } });
  if (!lookup) throw new AppError(404, 'NOT_FOUND', 'Değerlendirme bağlantısı kullanılamıyor.');
  await db.$transaction(async tx => {
    // Same lock order as status updates: conversation first, feedback second.
    await tx.$queryRaw(Prisma.sql`SELECT id FROM Conversation WHERE id = ${lookup.conversationId} FOR UPDATE`);
    const row = await tx.ticketFeedback.findUnique({ where: { id: lookup.id }, include: feedbackInclude });
    if (ownerId && row?.customerId !== ownerId) throw new AppError(404, 'NOT_FOUND', 'Değerlendirme bulunamadı.');
    const state = feedbackState(row);
    if (state !== 'ready') throw new AppError(state === 'expired' ? 410 : 409, 'FEEDBACK_UNAVAILABLE', 'Bu talep şu anda değerlendirilemez.');
    const saved = await tx.ticketFeedback.updateMany({ where: { id: lookup.id, rating: null, expiresAt: { gt: new Date() } }, data: { rating: answer.rating, comment: answer.comment || null, submittedAt: new Date() } });
    if (saved.count !== 1) throw new AppError(409, 'FEEDBACK_UNAVAILABLE', 'Bu talep şu anda değerlendirilemez.');
  });
  publishChange(lookup.conversationId);
  return { state: 'submitted' as const };
}

export async function submitPublicFeedback(token: string, input: unknown) {
  if (!feedbackTokenSchema.safeParse(token).success) throw new AppError(404, 'NOT_FOUND', 'Değerlendirme bağlantısı kullanılamıyor.');
  return submitFeedback({ tokenHash: feedbackTokenHash(token) }, input);
}
export async function submitCustomerFeedback(actor: Actor, id: string, input: unknown) {
  await ownerConversation(actor, id);
  return submitFeedback({ conversationId: id }, input, actor.id);
}

export const feedbackReportQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1), limit: z.coerce.number().int().min(1).max(100).default(15),
  days: z.coerce.number().int().min(1).max(365).default(30), staffId: z.uuid().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(), search: z.string().trim().max(200).optional(),
});
type ReportQuery = z.infer<typeof feedbackReportQuery>;

export async function feedbackReports(actor: Actor, q: ReportQuery) {
  if (actor.role === 'CUSTOMER' || !can(actor, 'reports.view')) throw new AppError(403, 'FORBIDDEN', 'Raporlara erişim yetkiniz yok.');
  const to = new Date();
  const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate() - (q.days - 1)));
  const scope = permissionScope(actor);
  const where: Prisma.TicketFeedbackWhereInput = { AND: [
    // OWN reports follow the rated staff snapshot even after the conversation is reassigned.
    { conversation: { is: scope === 'OWN' ? { deletedAt: null } : visibility(actor) } },
    { customer: { is: { deletedAt: null } } },
    scope === 'OWN' ? { staffId: actor.id } : scope === 'DEPARTMENT' ? { staff: { departments: { some: { departmentId: { in: actor.departmentIds } } } } } : {},
    { OR: [{ submittedAt: { gte: from, lte: to } }, { submittedAt: null, createdAt: { gte: from, lte: to } }] },
    ...(q.staffId ? [{ staffId: q.staffId }] : []), ...(q.rating ? [{ rating: q.rating }] : []),
    ...(q.search ? [{ OR: [
      { customer: { is: { OR: [{ name: { contains: q.search } }, { company: { contains: q.search } }] } } },
      { staffName: { contains: q.search } },
      { staff: { is: { name: { contains: q.search } } } },
      ...ticketNumberSearch(q.search).map(condition => ({ conversation: { is: condition } })),
    ] }] : []),
  ] };
  return db.$transaction(async tx => {
    const total = await tx.ticketFeedback.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / q.limit));
    const page = Math.min(q.page, totalPages);
    const rows = await tx.ticketFeedback.findMany({ where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * q.limit, take: q.limit,
      include: { conversation: { select: { id: true, number: true, subject: true } }, customer: { select: { id: true, name: true } }, deliveryJob: { select: { channel: true, status: true, lastError: true } } },
    });
    const groups = await tx.ticketFeedback.groupBy({ by: ['staffId', 'rating'], where: { AND: [where, { rating: { not: null }, excludedAt: null }] }, _count: { _all: true } });
    const people = await tx.ticketFeedback.groupBy({ by: ['staffId', 'staffName'], where });
    const staff = [...new Map(people.map(person => [person.staffId, { id: person.staffId, name: person.staffName, count: 0, average: null as number | null, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } }])).values()];
    let count = 0, sum = 0;
    for (const person of staff) {
      let staffSum = 0;
      for (const group of groups.filter(group => group.staffId === person.id && group.rating !== null)) {
        person.count += group._count._all;
        staffSum += group.rating! * group._count._all;
        person.distribution[String(group.rating) as keyof typeof person.distribution] += group._count._all;
      }
      person.average = person.count ? staffSum / person.count : null;
      count += person.count; sum += staffSum;
    }
    staff.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    return {
      data: { rows: rows.map(row => ({ id: row.id, createdAt: row.createdAt, submittedAt: row.submittedAt, expiresAt: row.expiresAt,
        rating: row.rating, comment: row.comment, excludedAt: row.excludedAt, excludedReason: row.excludedReason,
        staff: { id: row.staffId, name: row.staffName }, customer: row.customer, conversation: row.conversation,
        delivery: { channel: row.deliveryJob?.channel ?? row.deliveryChannel, status: row.deliveryJob?.status ?? (['FORM', 'PANEL'].includes(row.deliveryChannel ?? '') ? 'IN_APP' : 'NOT_AVAILABLE'),
          lastError: (row.deliveryJob?.lastError ?? row.deliveryError)?.replace(/https?:\/\/\S+/g, '[bağlantı gizlendi]') ?? null },
      })), staff, summary: { count, average: count ? sum / count : null } },
      pagination: { page, limit: q.limit, total, totalPages },
    };
  });
}

export async function excludeFeedback(actor: Actor, id: string, input: unknown) {
  if (actor.role !== 'ADMIN' || !can(actor, 'reports.view')) throw new AppError(403, 'FORBIDDEN', 'Bu işlemi yalnızca yetkili yönetici yapabilir.');
  const { reason } = z.object({ reason: z.string().trim().min(10).max(1000) }).strict().parse(input);
  await db.$transaction(async tx => {
    const found = await tx.ticketFeedback.findFirst({ where: { id, conversation: { is: visibility(actor) } }, select: { id: true, conversationId: true } });
    if (!found) throw new AppError(404, 'NOT_FOUND', 'Değerlendirme bulunamadı.');
    const saved = await tx.ticketFeedback.updateMany({ where: { id, rating: { not: null }, excludedAt: null }, data: { excludedAt: new Date(), excludedReason: reason, excludedById: actor.id } });
    if (!saved.count) throw new AppError(409, 'FEEDBACK_UNAVAILABLE', 'Bu değerlendirme zaten çıkarılmış veya henüz yanıtlanmamış.');
    await tx.activityLog.create({ data: { userId: actor.id, entityId: found.conversationId, entityType: 'TicketFeedback', action: 'feedback.excluded', metadata: { feedbackId: id, reason }, ipAddress: actor.ipAddress } });
  });
  publishChange();
}
