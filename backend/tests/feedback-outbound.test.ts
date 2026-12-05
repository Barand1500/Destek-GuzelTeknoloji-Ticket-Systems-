import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import nodemailer from 'nodemailer';
import { db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { createFeedbackOnResolution } from '../src/services/feedback.service.js';
import { processOutboundQueue } from '../src/services/outbound-queue.service.js';
import type { Actor } from '../src/types/express.js';
import { receiveMetaWebhook } from '../src/services/integrations.service.js';

test('encrypted invitations dispatch through email, SMS and approved WhatsApp template without persisting plaintext', async t => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});
  assert.ok(['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(env.DATABASE_URL).hostname));
  const suffix = randomUUID();
  const dept = await db.department.create({ data: { name: `Feedback delivery ${suffix}` } });
  const staff = await db.user.create({ data: { name: 'Feedback delivery staff', role: 'ADMIN', passwordHash: 'unused' } });
  const customer = await db.user.create({ data: { name: 'Feedback delivery customer', role: 'CUSTOMER', passwordHash: 'unused', email: `${suffix}@example.invalid`, phone: '05321234567' } });
  const actor: Actor = { id: staff.id, name: staff.name, email: '', role: 'ADMIN', departmentIds: [dept.id], sessionId: suffix };
  const ids: string[] = [];
  const originalTx = db.$transaction.bind(db);
  const oldTemplate = env.WHATSAPP_FEEDBACK_TEMPLATE_NAME;
  const originalSettings = db.integrationSettings.findUnique;
  const deliveries: { channel: string; text: string }[] = [];
  let whatsappMode: 'ok' | 'timeout' | 'reject' = 'ok';
  let mailFails = false;
  db.$transaction = ((work: any, options?: any) => originalTx(async tx => {
    tx.integrationSettings.findUnique = db.integrationSettings.findUnique;
    const upsert = tx.outboundMessage.upsert.bind(tx.outboundMessage);
    tx.outboundMessage.upsert = ((args: any) => upsert({ ...args, create: { ...args.create, availableAt: new Date('2099-01-01') } })) as typeof upsert;
    const updateMany = tx.outboundMessage.updateMany.bind(tx.outboundMessage);
    tx.outboundMessage.updateMany = ((args: any) => updateMany(args.data.channel ? { ...args, data: { ...args.data, availableAt: new Date('2099-01-01') } } : args)) as typeof updateMany;
    return work(tx);
  }, options)) as typeof db.$transaction;
  db.integrationSettings.findUnique = (async () => ({ smtpEnabled: true, smtpHost: 'smtp.example.invalid', smtpFromAddress: 'support@example.invalid', smtpPort: 587,
    smsEnabled: true, smsApiUser: 'test', smsApiPassword: 'test', smsSender: 'Test', whatsappEnabled: true, whatsappPhoneNumberId: 'test', whatsappAccessToken: 'test', whatsappAppSecret: 'feedback-fallback-secret' })) as typeof originalSettings;
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (mail: any) => {
    deliveries.push({ channel: 'EMAIL', text: mail.text });
    if (mailFails) throw Object.assign(new Error('Mock SMTP rejection'), { code: 'EAUTH' });
    return { accepted: [mail.to], rejected: [], messageId: mail.messageId, response: '250 OK' };
  } }));
  t.mock.method(globalThis, 'fetch', async (url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (String(url).includes('netgsm')) {
      deliveries.push({ channel: 'SMS', text: body.messages[0].msg });
      return Response.json({ code: '00', jobid: `sms-${suffix}` });
    }
    if (whatsappMode === 'timeout') throw Object.assign(new Error('Response unknown'), { code: 'ETIMEDOUT' });
    if (whatsappMode === 'reject') return Response.json({ error: { code: 132001, message: 'Template missing' } }, { status: 400 });
    assert.equal(body.type, 'template');
    deliveries.push({ channel: 'WHATSAPP', text: body.template.components[0].parameters[0].text });
    return Response.json({ messages: [{ id: `wa-${suffix}-${deliveries.length}` }] });
  });
  try {
    env.WHATSAPP_FEEDBACK_TEMPLATE_NAME = 'support_feedback';
    for (const channel of ['EMAIL', 'SMS', 'WHATSAPP'] as const) {
      const conversation = await db.conversation.create({ data: { subject: 'Delivery fixture', searchSubject: 'delivery fixture', channel, source: 'TICKET', customerId: customer.id, departmentId: dept.id, assignedAgentId: staff.id, status: 'RESOLVED' } });
      ids.push(conversation.id);
      await db.$transaction(tx => createFeedbackOnResolution(tx, actor, 'OPEN', conversation));
    }
    // A real development worker sees only far-future jobs, never these mock deliveries.
    await db.ticketFeedback.updateMany({ where: { conversationId: { in: ids } }, data: { expiresAt: new Date('2099-01-03') } });
    await processOutboundQueue(staff.id, () => new Date('2099-01-02'));
    assert.deepEqual(deliveries.map(x => x.channel).sort(), ['EMAIL', 'SMS', 'WHATSAPP']);
    assert.equal(await db.outboundMessage.count({ where: { userId: staff.id, status: 'SENT' } }), 3);
    for (const delivery of deliveries) {
      assert.match(delivery.text, /\/degerlendir\/[A-Za-z0-9_-]{43}/);
      assert.match(delivery.text, /Feedback delivery staff/);
    }
    const jobs = await db.outboundMessage.findMany({ where: { userId: staff.id } });
    for (const job of jobs) {
      const payload = JSON.stringify(job.payload);
      assert.equal(payload.includes('/degerlendir/'), false);
      assert.equal((job.payload as { text: string }).text, '');
    }
    async function whatsappFixture(email: string | null = `${suffix}@example.invalid`, template = false) {
      env.WHATSAPP_FEEDBACK_TEMPLATE_NAME = template ? 'support_feedback' : '';
      await db.user.update({ where: { id: customer.id }, data: { email } });
      const conversation = await db.conversation.create({ data: { subject: 'Fallback fixture', searchSubject: 'fallback fixture', channel: 'WHATSAPP', source: 'TICKET', customerId: customer.id, departmentId: dept.id, assignedAgentId: staff.id, status: 'RESOLVED' } });
      ids.push(conversation.id);
      await db.$transaction(tx => createFeedbackOnResolution(tx, actor, 'OPEN', conversation));
      const feedback = await db.ticketFeedback.update({ where: { conversationId: conversation.id }, data: { expiresAt: new Date('2099-01-03') } });
      return { conversation, feedback };
    }
    const process = () => processOutboundQueue(staff.id, () => new Date('2099-01-02'));
    await t.test('expired WhatsApp window chooses email once, never SMS, and reuses the invitation', async () => {
      const { conversation, feedback } = await whatsappFixture();
      const before = deliveries.length;
      await process(); await process();
      assert.deepEqual(deliveries.slice(before).map(x => x.channel), ['EMAIL']);
      const job = await db.outboundMessage.findUniqueOrThrow({ where: { id: feedback.deliveryJobId! } });
      assert.equal(job.channel, 'EMAIL'); assert.equal(job.status, 'SENT');
      assert.equal(await db.outboundMessage.count({ where: { conversationId: conversation.id } }), 1);
      assert.equal(await db.activityLog.count({ where: { entityId: conversation.id, action: 'feedback.delivery_fallback' } }), 1);
      assert.equal(JSON.stringify(job.payload).includes('/degerlendir/'), false);
    });
    await t.test('missing email chooses only SMS', async () => {
      await whatsappFixture(null);
      const before = deliveries.length;
      await process(); await process();
      assert.deepEqual(deliveries.slice(before).map(x => x.channel), ['SMS']);
    });
    await t.test('email failure stays email and cannot fan out to SMS', async () => {
      const { feedback } = await whatsappFixture();
      const before = deliveries.length;
      mailFails = true;
      try { await process(); await process(); } finally { mailFails = false; }
      assert.deepEqual(deliveries.slice(before).map(x => x.channel), ['EMAIL']);
      const job = await db.outboundMessage.findUniqueOrThrow({ where: { id: feedback.deliveryJobId! } });
      assert.equal(job.channel, 'EMAIL'); assert.equal(job.status, 'FAILED');
    });
    await t.test('definite provider rejection falls back but unknown timeout never switches channels', async () => {
      await whatsappFixture(`${suffix}@example.invalid`, true);
      let before = deliveries.length;
      whatsappMode = 'reject';
      await process();
      assert.deepEqual(deliveries.slice(before).map(x => x.channel), ['EMAIL']);
      const { feedback } = await whatsappFixture(`${suffix}@example.invalid`, true);
      before = deliveries.length;
      whatsappMode = 'timeout';
      await process();
      assert.deepEqual(deliveries.slice(before), []);
      const job = await db.outboundMessage.findUniqueOrThrow({ where: { id: feedback.deliveryJobId! } });
      assert.equal(job.channel, 'WHATSAPP'); assert.equal(job.attempts, 8); assert.equal(job.status, 'FAILED');
      whatsappMode = 'ok';
    });
    await t.test('signed failure webhook changes channel once and late WhatsApp receipts cannot overwrite email', async () => {
      const { conversation, feedback } = await whatsappFixture(`${suffix}@example.invalid`, true);
      const before = deliveries.length;
      await process();
      const job = await db.outboundMessage.findUniqueOrThrow({ where: { id: feedback.deliveryJobId! } });
      async function receipt(status: string) {
        const payload = { entry: [{ changes: [{ value: { statuses: [{ id: job.providerMessageId!, status, recipient_id: '905321234567', biz_opaque_callback_data: job.id, ...(status === 'failed' ? { errors: [{ code: 131047, message: 'Window expired' }] } : {}) }] } }] }] };
        const raw = Buffer.from(JSON.stringify(payload));
        await receiveMetaWebhook(payload, `sha256=${createHmac('sha256', 'feedback-fallback-secret').update(raw).digest('hex')}`, raw);
      }
      await receipt('failed'); await receipt('failed'); await receipt('sent');
      await process(); await receipt('read'); await process();
      assert.deepEqual(deliveries.slice(before).map(x => x.channel), ['WHATSAPP', 'EMAIL']);
      const current = await db.outboundMessage.findUniqueOrThrow({ where: { id: job.id } });
      assert.equal(current.channel, 'EMAIL'); assert.equal(current.status, 'SENT');
      assert.equal(await db.activityLog.count({ where: { entityId: conversation.id, action: 'feedback.delivery_fallback' } }), 1);
      assert.equal(await db.outboundMessage.count({ where: { conversationId: conversation.id } }), 1);
    });
  } finally {
    env.WHATSAPP_FEEDBACK_TEMPLATE_NAME = oldTemplate;
    db.integrationSettings.findUnique = originalSettings;
    db.$transaction = originalTx as typeof db.$transaction;
    await db.ticketFeedback.deleteMany({ where: { conversationId: { in: ids } } });
    await db.activityLog.deleteMany({ where: { userId: staff.id } });
    await db.outboundMessage.deleteMany({ where: { userId: staff.id } });
    await db.externalMessage.deleteMany({ where: { conversationId: { in: ids } } });
    await db.conversation.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: [staff.id, customer.id] } } });
    await db.department.delete({ where: { id: dept.id } });
    await db.$disconnect();
  }
});
