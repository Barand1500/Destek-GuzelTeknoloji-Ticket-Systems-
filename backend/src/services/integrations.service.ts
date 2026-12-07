import { returnResolutionCredit } from './agreements.service.js';
import { moveFeedbackFromWhatsapp } from './feedback-fallback.js';
import { assertUniqueCustomerContact } from './customer-contact-uniqueness.js';
import bcrypt from "bcrypt";
import { canonicalPhone, matchesPhone } from "./inbound-phone-matching.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "../config/db.js";
import { AppError } from "../utils/errors.js";
import { notifyConversation, publishChange } from "./events.service.js";
import type { ConversationChannel } from "../generated/prisma/enums.js";
import { withStoredUploads, discardStoredUploads, type StoredUpload } from './uploads.service.js';
import { downloadWhatsappImage, downloadWhatsappDocument, uploadWhatsappMedia, whatsappFileKind } from './whatsapp-media.service.js';
import { whatsappReplyTarget, whatsappOutboundProvider } from './whatsapp-routing.service.js';
import { acceptsIncomingDate } from './inbound-start-date.js';

type InboundMessage = { provider: string; externalId: string; channel: "EMAIL" | "SMS" | "WHATSAPP"; sender: { email?: string; phone?: string; name?: string }; subject?: string; body: string; departmentId?: string | null; attachments?: StoredUpload[]; replyToExternalId?: string; receivedAt?: Date };
type NetgsmResponse = { code?: string; description?: string; jobid?: string; msgheaders?: string[] };
type MetaResponse = { id?: string; display_phone_number?: string; verified_name?: string; messages?: Array<{ id?: string }>; error?: { message?: string; code?: number } };
const NETGSM_API = "https://api.netgsm.com.tr/sms/rest/v2";
const META_GRAPH_API = "https://graph.facebook.com/v25.0";
const ticketNumber = (value: string) => /#(?:TK-)?0*(\d{1,10})\b|\[(?:TK-)?0*(\d{1,10})\]/i.exec(value)?.slice(1).find(Boolean);
const normalizedPhone = (value?: string) => value?.replace(/\D/g, "") ?? "";

export function netgsmRecipient(value?: string) {
  const digits = normalizedPhone(value);
  if (digits.startsWith("0090") && digits.length === 14) return digits.slice(4);
  if (digits.startsWith("90") && digits.length === 12) return digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) return digits.slice(1);
  return digits;
}

export function whatsappRecipient(value?: string) {
  return canonicalPhone(value);
}

function providerMessage(prefix: string, response: Response, data: NetgsmResponse | MetaResponse) {
  const meta = data as MetaResponse;
  const netgsm = data as NetgsmResponse;
  const detail = meta.error?.message ?? netgsm.description;
  const code = meta.error?.code ?? netgsm.code;
  return `${prefix}${detail ? `: ${detail}` : ""}${code ? ` (kod: ${code})` : ` (HTTP ${response.status})`}`;
}

async function responseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  try { return JSON.parse(text) as T; }
  catch { throw new Error(`Sağlayıcı geçersiz yanıt verdi${text ? `: ${text.slice(0, 200)}` : "."}`); }
}

export async function testNetgsmConnection(settings: { smsApiUser: string; smsApiPassword: string; smsSender: string }) {
  const response = await fetch(`${NETGSM_API}/msgheader`, {
    headers: { Authorization: `Basic ${Buffer.from(`${settings.smsApiUser}:${settings.smsApiPassword}`).toString("base64")}` },
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson<NetgsmResponse>(response);
  if (!response.ok || data.code !== "00") throw new Error(providerMessage("Netgsm bağlantısı doğrulanamadı", response, data));
  const headers = data.msgheaders ?? [];
  if (!headers.some(header => header.toLocaleUpperCase("tr-TR") === settings.smsSender.toLocaleUpperCase("tr-TR"))) {
    throw new Error(`Netgsm hesabında “${settings.smsSender}” adlı onaylı gönderici başlığı bulunamadı.`);
  }
  return headers;
}

async function sendNetgsm(settings: { smsApiUser: string; smsApiPassword: string; smsSender: string }, phone: string, text: string) {
  const no = netgsmRecipient(phone);
  if (!/^5\d{9}$/.test(no)) throw new Error("SMS alıcısının telefonu 5XXXXXXXXX biçiminde geçerli bir Türkiye cep telefonu olmalıdır.");
  const response = await fetch(`${NETGSM_API}/send`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${settings.smsApiUser}:${settings.smsApiPassword}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ msgheader: settings.smsSender, messages: [{ msg: text, no }], encoding: "TR", iysfilter: "0" }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson<NetgsmResponse>(response);
  if (!response.ok || data.code !== "00") throw new Error(providerMessage("Netgsm SMS gönderimi başarısız", response, data));
  return data.jobid;
}

export async function sendFormLoginSmsCode(phone: string, code: string) {
  const settings = await db.integrationSettings.findUnique({ where: { id: "default" } });
  if (!settings?.smsEnabled || !settings.smsApiUser || !settings.smsApiPassword || !settings.smsSender) {
    throw new AppError(503, "SMS_OTP_NOT_CONFIGURED", "SMS doğrulaması için Netgsm entegrasyon ayarları gerekli.");
  }
  try {
    await sendNetgsm(settings, phone, `Destek taleplerinize giriş kodunuz: ${code}. Kod 10 dakika geçerlidir.`);
  } catch {
    throw new AppError(502, "SMS_OTP_DELIVERY_FAILED", "SMS doğrulama kodu gönderilemedi. Lütfen daha sonra tekrar deneyin.");
  }
}

export async function testWhatsappConnection(settings: { whatsappPhoneNumberId: string; whatsappAccessToken: string }) {
  const response = await fetch(`${META_GRAPH_API}/${encodeURIComponent(settings.whatsappPhoneNumberId)}?fields=id,display_phone_number,verified_name`, {
    headers: { Authorization: `Bearer ${settings.whatsappAccessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson<MetaResponse>(response);
  if (!response.ok || !data.id) throw new Error(providerMessage("Meta WhatsApp bağlantısı doğrulanamadı", response, data));
  return data;
}

export async function sendWhatsappAuthenticationCode(phone: string, code: string) {
  const settings = await db.integrationSettings.findUnique({ where: { id: "default" } });
  if (!settings?.whatsappEnabled || !settings.whatsappPhoneNumberId || !settings.whatsappAccessToken || !settings.whatsappAuthTemplateName) {
    throw new AppError(503, "WHATSAPP_OTP_NOT_CONFIGURED", "WhatsApp doğrulaması için etkin Meta bağlantısı ve onaylı kimlik doğrulama şablonu gerekli.");
  }
  const to = whatsappRecipient(phone);
  if (!/^\d{10,15}$/.test(to)) throw new AppError(400, "INVALID_PHONE", "WhatsApp telefon numarası geçerli değil.");
  const response = await fetch(`${META_GRAPH_API}/${encodeURIComponent(settings.whatsappPhoneNumberId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.whatsappAccessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", recipient_type: "individual", to, type: "template",
      template: {
        name: settings.whatsappAuthTemplateName,
        language: { code: settings.whatsappAuthTemplateLanguage },
        components: [
          { type: "body", parameters: [{ type: "text", text: code }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
        ],
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson<MetaResponse>(response);
  if (!response.ok || !data.messages?.[0]?.id) throw new AppError(502, "WHATSAPP_OTP_DELIVERY_FAILED", providerMessage("WhatsApp doğrulama kodu gönderilemedi", response, data));
}

export async function persistInboundMessage(input: InboundMessage) {
  const email = input.sender.email?.trim().toLowerCase();
  const phone = canonicalPhone(input.sender.phone);
  if (!email && !phone) throw new AppError(400, "INVALID_MESSAGE", "Gelen mesajın gönderen bilgisi eksik.");
  const channelNames: Record<string, string> = { WHATSAPP: "WhatsApp", SMS: "SMS", EMAIL: "E-posta" };
  const subject = (input.subject || (channelNames[input.channel] + " desteği")).slice(0, 200);
  // Keep matching and creation atomic, including simultaneous first messages.
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await db.$transaction(async tx => {
        const known = await tx.externalMessage.findUnique({ where: { provider_externalId: { provider: input.provider, externalId: input.externalId } } });
        if (known) return { conversationId: known.conversationId, attachmentsStored: false };
        const candidates = await tx.user.findMany({
          where: { role: "CUSTOMER", deletedAt: null, OR: [
            ...(email ? [{ email }, { extraEmails: { contains: email } }] : []),
            ...(phone ? [{ phone: { not: null } }, { extraPhones: { not: null } }] : []),
          ] },
          select: { id: true, name: true, email: true, phone: true, extraPhones: true, extraEmails: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });
        const matching = candidates.filter(customer =>
          Boolean(email && [customer.email, ...(customer.extraEmails ?? "").split(/[,;\n]+/)].some(value => value?.trim().toLowerCase() === email))
          || Boolean(phone && matchesPhone(customer, phone)));
        // Prefer original customers over later auto-created duplicates.
        let customer = matching[0];
        const number = input.channel === "WHATSAPP" ? undefined : ticketNumber((input.subject ?? "") + "\n" + input.body);
        let target = number && matching.length ? await tx.conversation.findFirst({ where: {
          number: Number(number), deletedAt: null, status: { not: "CLOSED" }, customerId: { in: matching.map(item => item.id) },
        } }) : null;
        if (target) customer = matching.find(item => item.id === target!.customerId)!;
        if (!customer) await assertUniqueCustomerContact(tx, { email, phone });
        if (!customer) customer = await tx.user.create({ data: {
          name: input.sender.name?.trim().slice(0, 100) || email || phone || "Bilinmeyen müşteri",
          email: email ?? null, phone: phone || null,
          passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12), role: "CUSTOMER",
        } });
        if (input.channel === "WHATSAPP") {
          target = await whatsappReplyTarget(tx, matching.length ? matching.map(item => item.id) : [customer.id], phone, input.replyToExternalId);
          if (target) customer = matching.find(item => item.id === target!.customerId) ?? customer;
        }
        if (!target) {
          const selected = input.departmentId ? await tx.department.findFirst({ where: { id: input.departmentId, isActive: true, deletedAt: null } }) : null;
          const department = selected ?? await tx.department.findFirst({ where: { isActive: true, deletedAt: null }, orderBy: { name: "asc" } });
          if (!department) throw new AppError(400, "NO_DEPARTMENT", "Gelen mesaj için aktif varsayılan departman bulunamadı.");
          target = await tx.conversation.create({ data: { subject, searchSubject: subject.normalize("NFKC").toLocaleLowerCase("tr-TR"), channel: input.channel as ConversationChannel, customerId: customer.id, departmentId: department.id } });
        }
        await tx.conversationMessage.create({ data: { conversationId: target.id, authorId: customer.id, body: input.body.slice(0, 10_000), type: "CUSTOMER_MESSAGE", attachments: { create: (input.attachments ?? []).map(file => ({ ...file, uploaderId: customer.id })) } } });
        await tx.externalMessage.create({ data: { provider: input.provider, externalId: input.externalId, channel: input.channel as ConversationChannel, conversationId: target.id, ...(input.receivedAt ? { createdAt: input.receivedAt } : {}) } });
        const actor = { id: customer.id, name: customer.name, email: customer.email ?? "", role: "CUSTOMER" as const, departmentIds: [], sessionId: input.provider };
        // WhatsApp follow-ups keep the original debit, even when the ticket reopens.
        if (input.channel !== 'WHATSAPP') await returnResolutionCredit(tx, actor, target);
        await tx.conversation.update({ where: { id: target.id }, data: {
          status: "OPEN", closedAt: null, resolvedAt: null,
          ...(input.channel === "WHATSAPP" && target.channel === 'TICKET' && target.replyChannels == null ? { channel: "WHATSAPP" } : {}),
        } });
        await tx.activityLog.create({ data: { userId: customer.id, action: "conversation." + input.channel.toLowerCase() + "_received", entityId: target.id, metadata: { provider: input.provider, externalId: input.externalId, ...(phone ? { senderPhone: phone } : {}), ...(email ? { senderEmail: email } : {}), attachmentCount: input.attachments?.length ?? 0, ...(input.attachments?.length === 1 ? { originalName: input.attachments[0].originalName } : {}) } } });
        await notifyConversation(tx, actor, { ...target, customer }, "MESSAGE_RECEIVED", "Yeni " + channelNames[input.channel] + " mesajı");
        return { conversationId: target.id, attachmentsStored: true };
      }, { isolationLevel: "Serializable", timeout: 15_000 });
      if (!result.attachmentsStored) await discardStoredUploads(input.attachments ?? []);
      publishChange(result.conversationId);
      return result.conversationId;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (attempt >= 3 || (code !== "P2034" && code !== "P2002")) throw error;
    }
  }
}

const equalsSecret = (provided: string | undefined, expected: string) => {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
export async function receiveNetgsmMessage(body: Record<string, unknown>, secret?: string) {
  const settings = await db.integrationSettings.findUnique({ where: { id: "default" } });
  if (!settings?.smsEnabled || !equalsSecret(secret, settings.smsWebhookSecret)) throw new AppError(401, "INVALID_WEBHOOK", "Netgsm webhook doğrulaması başarısız.");
  if (!acceptsIncomingDate(settings.incomingMessagesSince, body.messageDateTime ?? body.timestamp)) return null;
  const phone = String(body.sourceNumber ?? body.msisdn ?? body.from ?? body.sender ?? "");
  const text = String(body.message ?? body.text ?? body.content ?? "").trim();
  const externalId = String(body.messageId ?? body.id ?? `${phone}:${body.messageDateTime ?? body.timestamp ?? text}`);
  if (!phone || !text) throw new AppError(400, "INVALID_MESSAGE", "Netgsm mesajı eksik.");
  return persistInboundMessage({ provider: "netgsm", externalId, channel: "SMS", sender: { phone, name: String(body.name ?? "") || undefined }, body: text, subject: "SMS desteği", departmentId: settings.smsDepartmentId });
}
export async function verifyMetaWebhook(mode?: string, token?: string, challenge?: string) {
  const settings = await db.integrationSettings.findUnique({ where: { id: "default" } });
  return Boolean(settings?.whatsappEnabled && mode === "subscribe" && equalsSecret(token, settings.whatsappVerifyToken)) ? challenge : null;
}
export async function receiveMetaWebhook(payload: any, signature?: string, rawBody?: Buffer) {
  const settings = await db.integrationSettings.findUnique({ where: { id: "default" } });
  if (!settings?.whatsappEnabled || !settings.whatsappAppSecret || !rawBody) throw new AppError(401, "INVALID_WEBHOOK", "WhatsApp webhook doğrulaması başarısız.");
  const expected = `sha256=${(await import("node:crypto")).createHmac("sha256", settings.whatsappAppSecret).update(rawBody).digest("hex")}`;
  if (!equalsSecret(signature, expected)) throw new AppError(401, "INVALID_WEBHOOK", "WhatsApp webhook imzası geçersiz.");
  const ids: string[] = [];
  for (const entry of payload.entry ?? []) for (const change of entry.changes ?? []) {
    const value = change.value ?? {}; const contacts = new Map<string, string | undefined>((value.contacts ?? []).map((contact: any): [string, string | undefined] => [String(contact.wa_id), typeof contact.profile?.name === "string" ? contact.profile.name : undefined]));
    for (const status of value.statuses ?? []) await recordWhatsappStatus(status);
    for (const message of value.messages ?? []) {
      if (!acceptsIncomingDate(settings.incomingMessagesSince, message.timestamp)) continue;
      const image = message.type === 'image' && typeof message.image?.id === 'string' ? message.image : undefined;
      const document = message.type === 'document' && typeof message.document?.id === 'string' ? message.document : undefined;
      const text = message.text?.body ?? message.button?.text ?? message.interactive?.button_reply?.title ?? image?.caption ?? document?.caption;
      if (!message.id || !message.from || (!text && !image && !document)) continue;
      const known = await db.externalMessage.findUnique({ where: { provider_externalId: { provider: 'meta-whatsapp', externalId: message.id } } });
      if (known) { ids.push(known.conversationId); continue; }
      const files = image ? [await downloadWhatsappImage(image.id, settings.whatsappAccessToken, settings.whatsappPhoneNumberId)] : document ? [await downloadWhatsappDocument(document.id, settings.whatsappAccessToken, settings.whatsappPhoneNumberId, typeof document.filename === 'string' ? document.filename : undefined)] : [];
      ids.push(await withStoredUploads(files, attachments => persistInboundMessage({ provider: "meta-whatsapp", externalId: message.id, channel: "WHATSAPP", ...(Number.isFinite(Number(message.timestamp)) && Number(message.timestamp) > 0 && Number(message.timestamp) < 8.64e12 ? { receivedAt: new Date(Number(message.timestamp) * 1000) } : {}), sender: { phone: message.from, name: contacts.get(message.from) }, body: text || (document ? 'Belge' : 'Fotoğraf'), subject: "WhatsApp desteği", departmentId: settings.whatsappDepartmentId, attachments, replyToExternalId: typeof message.context?.id === "string" ? message.context.id : undefined })));
    }
  }
  return ids;
}
export async function sendChannelReply(channel: ConversationChannel, recipient: { email?: string | null; phone?: string | null }, text: string, callbackId?: string, file?: StoredUpload) {
  const settings = await db.integrationSettings.findUnique({ where: { id: "default" } });
  if (channel === "SMS") {
    if (!settings?.smsEnabled || !recipient.phone) throw new Error("SMS gönderim ayarı veya alıcı telefonu eksik.");
    return await sendNetgsm(settings, recipient.phone, text);
  }
  if (channel === "WHATSAPP") {
    if (!settings?.whatsappEnabled || !settings.whatsappPhoneNumberId || !settings.whatsappAccessToken || !recipient.phone) throw new Error("WhatsApp gönderim ayarı veya alıcı telefonu eksik.");
    const to = whatsappRecipient(recipient.phone);
    if (!/^\d{10,15}$/.test(to)) throw new Error("WhatsApp alıcısının telefon numarası ülke koduyla birlikte geçerli değil.");
    const media = file ? await uploadWhatsappMedia(file, settings.whatsappAccessToken, settings.whatsappPhoneNumberId) : undefined;
    const message = media ? { type: media.kind, [media.kind]: { id: media.id, ...(text ? { caption: text } : {}), ...(media.kind === 'document' ? { filename: file!.originalName } : {}) } } : { type: 'text', text: { preview_url: false, body: text } };
    const response = await fetch(`${META_GRAPH_API}/${encodeURIComponent(settings.whatsappPhoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.whatsappAccessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...message, ...(callbackId ? { biz_opaque_callback_data: callbackId } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await responseJson<MetaResponse>(response);
    if (!response.ok || !data.messages?.[0]?.id) throw Object.assign(new Error(providerMessage("WhatsApp mesajı gönderilemedi", response, data)), { statusCode: response.status, providerCode: data.error?.code });
    return data.messages[0].id;
  }
}

// Create correlation before the HTTP request: a webhook may arrive before its response.
export async function sendConversationChannelReply(channel: "SMS" | "WHATSAPP", recipient: { phone?: string | null }, text: string, context: { conversationId: string; userId: string; messageId?: string }, files: StoredUpload[] = []) {
  if (channel === 'WHATSAPP' && files.length) return sendConversationWhatsappFiles(recipient, text, context, files);
  return sendTrackedChannelReply(channel, recipient, text, context);
}

async function sendConversationWhatsappFiles(recipient: { phone?: string | null }, text: string, context: { conversationId: string; userId: string; messageId?: string }, files: StoredUpload[]) {
  files.forEach(whatsappFileKind);
  // A media caption is limited to 1024 characters. Keep longer text intact in
  // its own message; every attachment gets its own delivery correlation ID.
  if (!files.length || text.length > 1024) {
    const characters = Array.from(text);
    for (let offset = 0; offset < characters.length; offset += 4096) await sendTrackedChannelReply('WHATSAPP', recipient, characters.slice(offset, offset + 4096).join(''), context);
  }
  for (const [index, file] of files.entries()) await sendTrackedChannelReply('WHATSAPP', recipient, index === 0 && text.length <= 1024 ? text : '', context, file);
}

async function sendTrackedChannelReply(channel: "SMS" | "WHATSAPP", recipient: { phone?: string | null }, text: string, context: { conversationId: string; userId: string; messageId?: string }, file?: StoredUpload) {
  const metadata = { channel, recipient: recipient.phone ?? "", ...(context.messageId ? { messageId: context.messageId } : {}), ...(file ? { originalName: file.originalName, attachmentCount: 1 } : {}) };
  const log = await db.activityLog.create({ data: { userId: context.userId, entityId: context.conversationId, action: "conversation.channel_reply_requested", metadata } });
  let providerMessageId: string | undefined;
  try {
    providerMessageId = await sendChannelReply(channel, recipient, text, log.id, file);
  } catch (error) {
    await db.activityLog.update({ where: { id: log.id }, data: { action: "conversation.channel_reply_failed", metadata: { ...metadata, reason: error instanceof Error ? error.message : String(error) } } });
    publishChange(context.conversationId);
    return;
  }
  await db.activityLog.update({ where: { id: log.id }, data: { action: "conversation.channel_reply_sent", metadata: { ...metadata, ...(providerMessageId ? { providerMessageId } : {}) } } });
  if (channel === 'WHATSAPP' && providerMessageId && recipient.phone) {
    const provider = whatsappOutboundProvider(recipient.phone);
    await db.externalMessage.upsert({ where: { provider_externalId: { provider, externalId: providerMessageId } }, create: { provider, externalId: providerMessageId, channel: 'WHATSAPP', conversationId: context.conversationId }, update: {} });
  }
  publishChange(context.conversationId);
}

async function recordWhatsappStatus(status: any) {
  if (typeof status.id !== "string" || !["sent", "delivered", "read", "failed", "deleted"].includes(status.status)) return;
  const source = await db.activityLog.findFirst({ where: {
    action: { in: ["conversation.channel_reply_requested", "conversation.channel_reply_sent", "conversation.channel_reply_failed"] },
    AND: [{ metadata: { path: "$.channel", equals: "WHATSAPP" } }, { OR: [
      ...(typeof status.biz_opaque_callback_data === "string" ? [{ id: status.biz_opaque_callback_data }] : []),
      { metadata: { path: "$.providerMessageId", equals: status.id } },
    ] }],
  } });
  if (!source) {
    console.warn("[WhatsApp webhook] Eşleştirilemeyen teslimat bildirimi", { providerMessageId: status.id, status: status.status, errorCodes: (status.errors ?? []).map((error: any) => error.code) });
    return;
  }
  const errors = (Array.isArray(status.errors) ? status.errors : []).map((error: any) => ({
    code: String(error.code ?? "UNKNOWN"),
    title: String(error.title ?? ""),
    message: String(error.message ?? ""),
    details: String(error.error_data?.details ?? ""),
  }));
  const reason = errors.map((error: typeof errors[number]) => [`Kod: ${error.code}`, error.title, error.message, error.details].filter(Boolean).join(" · ")).join("; ");
  const timestamp = Number(status.timestamp);
  const providerTimestamp = Number.isFinite(timestamp) && timestamp > 0 && timestamp < 8.64e12 ? new Date(timestamp * 1000).toISOString() : undefined;
  try {
    await db.$transaction(async tx => {
      // The unique provider/externalId key makes webhook retries idempotent.
      await tx.externalMessage.create({ data: { provider: "meta-whatsapp-status", externalId: `${status.id}:${status.status}`, channel: "WHATSAPP", conversationId: source.entityId } });
      const sourceMetadata = source.metadata && typeof source.metadata === 'object' && !Array.isArray(source.metadata) ? source.metadata : {};
      if (sourceMetadata.outboundJobId === source.id && status.status === 'failed') {
        const job = await tx.outboundMessage.findUnique({ where: { id: source.id } });
        if (job && (!job.providerMessageId || job.providerMessageId === status.id)) {
          for (const error of errors) {
            if (await moveFeedbackFromWhatsapp(tx, job, { providerCode: Number(error.code) }, { status: { in: ['PENDING', 'PROCESSING', 'SENT'] }, providerMessageId: job.providerMessageId })) break;
          }
        }
      }
      if (sourceMetadata.outboundJobId === source.id && ['sent', 'delivered', 'read'].includes(status.status)) {
        const saved = await tx.outboundMessage.updateMany({ where: { id: source.id, channel: 'WHATSAPP', status: { in: ['PENDING', 'PROCESSING'] } }, data: { status: 'SENT', providerMessageId: status.id, lastError: null, leaseToken: null, leaseUntil: null } });
        if (saved.count) {
          await tx.activityLog.update({ where: { id: source.id }, data: { action: 'conversation.channel_reply_sent', metadata: { ...sourceMetadata, providerMessageId: status.id } } });
          if (typeof sourceMetadata.recipient === 'string') {
            const provider = whatsappOutboundProvider(sourceMetadata.recipient);
            await tx.externalMessage.upsert({ where: { provider_externalId: { provider, externalId: status.id } }, create: { provider, externalId: status.id, channel: 'WHATSAPP', conversationId: source.entityId }, update: {} });
          }
        }
      }
      await tx.activityLog.create({ data: { userId: source.userId, entityId: source.entityId, action: `conversation.whatsapp_${status.status}`, metadata: {
        channel: "WHATSAPP", providerMessageId: status.id, status: status.status,
        ...(source.metadata && typeof source.metadata === 'object' && !Array.isArray(source.metadata) && typeof source.metadata.originalName === 'string' ? { originalName: source.metadata.originalName, attachmentCount: 1 } : {}),
        recipient: typeof status.recipient_id === "string" ? status.recipient_id : "",
        ...(providerTimestamp ? { providerTimestamp } : {}), ...(reason ? { reason, errors } : {}),
      } } });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return;
    throw error;
  }
  publishChange(source.entityId);
}

/** Sends an explicitly configured approved utility template, never a session text or OTP template. */
export async function sendWhatsappTemplate(phone: string, template: { name: string; language: string; parameters: string[] }, callbackId?: string) {
  const settings = await db.integrationSettings.findUnique({ where: { id: 'default' } });
  const to = whatsappRecipient(phone);
  if (!settings?.whatsappEnabled || !settings.whatsappPhoneNumberId || !settings.whatsappAccessToken || !/^[1-9]\d{9,14}$/.test(to) || !/^[a-z0-9_]+$/.test(template.name) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(template.language) || template.parameters.length !== 1) {
    throw Object.assign(new Error('WhatsApp �ablon g�nderim ayarlar� ge�ersiz.'), { code: 'INVALID_WHATSAPP_TEMPLATE' });
  }
  const response = await fetch(`${META_GRAPH_API}/${encodeURIComponent(settings.whatsappPhoneNumberId)}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${settings.whatsappAccessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template', template: { name: template.name, language: { code: template.language }, components: [{ type: 'body', parameters: template.parameters.map(text => ({ type: 'text', text })) }] }, ...(callbackId ? { biz_opaque_callback_data: callbackId } : {}) }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson<MetaResponse>(response);
  if (!response.ok || !data.messages?.[0]?.id) throw Object.assign(new Error(providerMessage('WhatsApp �ablonu g�nderilemedi', response, data)), { statusCode: response.status, providerCode: data.error?.code });
  return data.messages[0].id;
}
