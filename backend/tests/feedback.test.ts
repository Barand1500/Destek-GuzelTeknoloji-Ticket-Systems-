import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Actor } from '../src/types/express.js';
import { db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import * as feedback from '../src/services/feedback.service.js';
import { updateConversation } from '../src/services/conversations.service.js';
import { feedbackTokenHash } from '../src/services/feedback-policy.js';
import { openFeedbackInvitation, type SealedFeedbackInvitation } from '../src/services/feedback-delivery.js';
import { processOutboundQueue } from '../src/services/outbound-queue.service.js';

test('personnel feedback persists once, checks ownership and scope, and audits exclusion', async t => {
  assert.ok(['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(env.DATABASE_URL).hostname), 'Integration fixtures require a local database');
  const prefix = `Feedback-${randomUUID()}`;
  const users: string[] = [], conversations: string[] = [];
  const dept = await db.department.create({ data: { name: prefix } });
  const otherDept = await db.department.create({ data: { name: `${prefix}-other` } });
  async function makeUser(role: 'ADMIN' | 'AGENT' | 'CUSTOMER', suffix: string, contact = true): Promise<Actor> {
    const user = await db.user.create({ data: { name: `${prefix}-${suffix}`, role, passwordHash: 'not-a-login-password',
      ...(contact ? { email: `${suffix}-${randomUUID()}@example.invalid` } : {}),
      ...(role !== 'CUSTOMER' ? { departments: { create: { departmentId: dept.id } } } : {}),
    } });
    users.push(user.id);
    return { id: user.id, name: user.name, email: user.email ?? '', role, sessionId: randomUUID(), departmentIds: [dept.id] };
  }
  const originalTransaction = db.$transaction.bind(db);
  // Test jobs must not be picked up by a concurrently running development worker.
  db.$transaction = ((work: any, options?: any) => originalTransaction(async tx => {
    const upsert = tx.outboundMessage.upsert.bind(tx.outboundMessage);
    tx.outboundMessage.upsert = ((args: any) => upsert({ ...args, create: { ...args.create, availableAt: new Date('2099-01-01') } })) as typeof upsert;
    return work(tx);
  }, options)) as typeof db.$transaction;
  try {
    const admin = await makeUser('ADMIN', 'admin');
    const staff = await makeUser('AGENT', 'staff');
    const second = await makeUser('AGENT', 'second');
    const customer = await makeUser('CUSTOMER', 'customer');
    const stranger = await makeUser('CUSTOMER', 'stranger');
    const noContact = await makeUser('CUSTOMER', 'no-contact', false);
    async function conversation(customerId = customer.id, options: { channel?: 'TICKET' | 'SMS' | 'WHATSAPP' | 'EMAIL' | 'FORM'; assignedAgentId?: string | null; status?: string } = {}) {
      const row = await db.conversation.create({ data: { subject: prefix, searchSubject: prefix.toLowerCase(), customerId, departmentId: dept.id,
        assignedAgentId: options.assignedAgentId === undefined ? staff.id : options.assignedAgentId,
        channel: options.channel ?? 'EMAIL', source: 'TICKET', status: options.status ?? 'OPEN', replyChannels: [],
      } });
      conversations.push(row.id);
      return row;
    }
    async function resolve(id: string) { return updateConversation(admin, id, { status: 'RESOLVED' }); }
    async function tokenFor(id: string) {
      const row = await db.ticketFeedback.findUniqueOrThrow({ where: { conversationId: id }, include: { deliveryJob: true } });
      const text = openFeedbackInvitation((row.deliveryJob!.payload as { feedbackInvitation: SealedFeedbackInvitation }).feedbackInvitation, env.JWT_ACCESS_SECRET);
      const token = text.match(/\/degerlendir\/([A-Za-z0-9_-]{43})/)![1];
      return { row, token };
    }
    await t.test('form and customer panel feedback stays in the conversation without outbound mail', async () => {
      for (const channel of ['FORM', 'TICKET'] as const) {
        const ticket = await conversation(customer.id, { channel });
        await resolve(ticket.id);
        const row = await db.ticketFeedback.findUniqueOrThrow({ where: { conversationId: ticket.id } });
        assert.equal(row.deliveryJobId, null);
        assert.equal(row.deliveryError, null);
        assert.equal(row.deliveryChannel, channel === 'FORM' ? 'FORM' : 'PANEL');
        assert.equal(await db.outboundMessage.count({ where: { dedupeKey: `feedback:${row.id}` } }), 0);
        assert.equal((await feedback.customerFeedback({ ...admin, id: customer.id, role: 'CUSTOMER' }, ticket.id)).state, 'ready');
      }
    });
    const base = await conversation();
    await db.conversationAssignee.createMany({ data: [{ conversationId: base.id, userId: staff.id }, { conversationId: base.id, userId: second.id }] });
    await resolve(base.id);
    const { row: first, token } = await tokenFor(base.id);
    await t.test('resolution snapshots the primary assignee and queues only one immediate invitation', async () => {
      assert.equal(first.staffId, staff.id);
      assert.equal(first.tokenHash, feedbackTokenHash(token));
      assert.notEqual(first.tokenHash, token);
      assert.equal(JSON.stringify(first.deliveryJob!.payload).includes(token), false);
      assert.ok(first.expiresAt.getTime() - first.createdAt.getTime() <= 7 * 86400000 + 2000);
      assert.ok(first.expiresAt.getTime() - first.createdAt.getTime() >= 7 * 86400000 - 2000);
      assert.equal(first.deliveryJob?.channel, 'EMAIL');
      assert.equal(first.deliveryJob?.dedupeKey, `feedback:${first.id}`);
      assert.equal(first.deliveryJob?.status, 'PENDING');
      assert.equal((await feedback.publicFeedback(token)).state, 'ready');
      await updateConversation(admin, base.id, { assignedAgentIds: [second.id] });
      await updateConversation(admin, base.id, { status: 'OPEN' });
      assert.equal((await feedback.publicFeedback(token)).state, 'reopened');
      await assert.rejects(feedback.submitPublicFeedback(token, { rating: 1 }), { code: 'FEEDBACK_UNAVAILABLE' });
      await resolve(base.id);
      const after = await db.ticketFeedback.findUniqueOrThrow({ where: { conversationId: base.id } });
      assert.equal(after.id, first.id); assert.equal(after.staffId, staff.id);
      assert.equal(await db.outboundMessage.count({ where: { dedupeKey: `feedback:${first.id}` } }), 1);
    });
    await t.test('public and owner submissions race safely; repeated links reveal no answer', async () => {
      const attempts = await Promise.allSettled([
        feedback.submitPublicFeedback(token, { rating: 5, comment: 'İyi destek' }),
        feedback.submitCustomerFeedback(customer, base.id, { rating: 3, comment: 'Normal destek' }),
      ]);
      assert.equal(attempts.filter(x => x.status === 'fulfilled').length, 1);
      assert.equal(attempts.filter(x => x.status === 'rejected').length, 1);
      const record = await db.ticketFeedback.findUniqueOrThrow({ where: { id: first.id } });
      assert.ok([3, 5].includes(record.rating!));
      const publicView = await feedback.publicFeedback(token);
      assert.equal(publicView.state, 'submitted'); assert.equal('answer' in publicView, false);
      const own = await feedback.customerFeedback(customer, base.id);
      assert.equal(own.answer?.rating, record.rating);
      assert.equal(own.answer?.comment, record.comment);
      await assert.rejects(feedback.submitCustomerFeedback(customer, base.id, { rating: 1 }), { code: 'FEEDBACK_UNAVAILABLE' });
      await assert.rejects(feedback.customerFeedback(stranger, base.id), { code: 'NOT_FOUND' });
      await assert.rejects(feedback.customerFeedback(staff, base.id), { code: 'FORBIDDEN' });
      await assert.rejects(feedback.submitPublicFeedback(token, { rating: 5, staffId: second.id }));
    });
    await t.test('reports paginate, keep snapshot attribution and enforce department/own scopes', async () => {
      const ownActor = { ...staff, rolePermissions: ['reports.view'], roleScope: 'OWN' };
      const q = feedback.feedbackReportQuery.parse({ search: prefix, limit: 1 });
      const report = await feedback.feedbackReports(admin, q);
      assert.equal(report.data.summary.count, 1);
      assert.equal(report.data.staff.find(x => x.id === staff.id)?.count, 1);
      assert.equal(report.data.rows.length, 1);
      assert.equal('tokenHash' in report.data.rows[0], false);
      assert.equal('deliveryJob' in report.data.rows[0], false);
      assert.equal((await feedback.feedbackReports(ownActor, q)).data.summary.count, 1);
      assert.equal((await feedback.feedbackReports({ ...ownActor, id: second.id }, q)).data.summary.count, 0);
      assert.equal((await feedback.feedbackReports({ ...staff, rolePermissions: ['reports.view'], roleScope: 'DEPARTMENT', departmentIds: [otherDept.id] }, q)).pagination.total, 0);
      await assert.rejects(feedback.feedbackReports(staff, q), { code: 'FORBIDDEN' });
      await assert.rejects(feedback.feedbackReports(customer, q), { code: 'FORBIDDEN' });
    });
    await t.test('report search matches ticket formats, customer and rated staff names', async () => {
      for (const search of [String(base.number), String(base.number).padStart(5, '0'), `TK-${String(base.number).padStart(5, '0')}`, `#TK-${String(base.number).padStart(5, '0')}`]) {
        const report = await feedback.feedbackReports(admin, feedback.feedbackReportQuery.parse({ search }));
        assert.equal(report.pagination.total, 1, search);
        assert.equal(report.data.rows[0].id, first.id, search);
      }
      for (const search of [customer.name, staff.name]) {
        const report = await feedback.feedbackReports(admin, feedback.feedbackReportQuery.parse({ search, limit: 100 }));
        assert.ok(report.data.rows.some(row => row.id === first.id), search);
      }
      const prefixReport = await feedback.feedbackReports(admin, feedback.feedbackReportQuery.parse({ search: 'TK', limit: 100 }));
      assert.ok(prefixReport.data.rows.some(row => row.id === first.id));
      const forbidden = await feedback.feedbackReports({ ...staff, rolePermissions: ['reports.view'], roleScope: 'OWN', id: second.id }, feedback.feedbackReportQuery.parse({ search: `#TK-${base.number}` }));
      assert.equal(forbidden.pagination.total, 0);
    });
    await t.test('admin exclusion keeps the original vote and audit while removing aggregates', async () => {
      const before = await db.ticketFeedback.findUniqueOrThrow({ where: { id: first.id } });
      await assert.rejects(feedback.excludeFeedback(staff, first.id, { reason: 'Tekrarlanan şüpheli oy' }), { code: 'FORBIDDEN' });
      await assert.rejects(feedback.excludeFeedback(admin, first.id, { reason: 'kısa' }));
      await feedback.excludeFeedback(admin, first.id, { reason: 'Test ortamında oluşturulan değerlendirme' });
      const after = await db.ticketFeedback.findUniqueOrThrow({ where: { id: first.id } });
      assert.equal(after.rating, before.rating); assert.equal(after.comment, before.comment); assert.equal(after.excludedById, admin.id);
      const report = await feedback.feedbackReports(admin, feedback.feedbackReportQuery.parse({ search: prefix }));
      assert.equal(report.data.summary.count, 0); assert.equal(report.data.summary.average, null);
      assert.equal(report.data.rows[0].excludedReason, 'Test ortamında oluşturulan değerlendirme');
      assert.equal(await db.activityLog.count({ where: { action: 'feedback.excluded', entityId: base.id } }), 1);
      await assert.rejects(feedback.excludeFeedback(admin, first.id, { reason: 'İkinci kez çıkarma girişimi' }), { code: 'FEEDBACK_UNAVAILABLE' });
      await assert.rejects(feedback.submitPublicFeedback(token, { rating: 1 }), { code: 'FEEDBACK_UNAVAILABLE' });
    });
    await t.test('no contact still permits panel votes; unassigned and staff-owned requests are skipped', async () => {
      const missing = await conversation(noContact.id); await resolve(missing.id);
      const row = await db.ticketFeedback.findUniqueOrThrow({ where: { conversationId: missing.id } });
      assert.equal(row.deliveryJobId, null); assert.match(row.deliveryError!, /iletişim/);
      await feedback.submitCustomerFeedback(noContact, missing.id, { rating: 4 });
      assert.equal((await feedback.customerFeedback(noContact, missing.id)).answer?.rating, 4);
      const unassigned = await conversation(customer.id, { assignedAgentId: null }); await resolve(unassigned.id);
      assert.equal(await db.ticketFeedback.count({ where: { conversationId: unassigned.id } }), 0);
      const self = await conversation(staff.id); await resolve(self.id);
      assert.equal(await db.ticketFeedback.count({ where: { conversationId: self.id } }), 0);
      const untouched = await conversation(customer.id, { status: 'RESOLVED' });
      await updateConversation(admin, untouched.id, { assignedAgentId: second.id });
      assert.equal(await db.ticketFeedback.count({ where: { conversationId: untouched.id } }), 0);
    });
    await t.test('expired and deleted links refuse votes; queued expired invitations are cancelled without sending', async () => {
      const ticket = await conversation(); await resolve(ticket.id);
      const { row, token: expiredToken } = await tokenFor(ticket.id);
      await db.ticketFeedback.update({ where: { id: row.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      assert.equal((await feedback.publicFeedback(expiredToken)).state, 'expired');
      await assert.rejects(feedback.submitPublicFeedback(expiredToken, { rating: 5 }), { code: 'FEEDBACK_UNAVAILABLE', status: 410 });
      await db.outboundMessage.update({ where: { id: row.deliveryJobId! }, data: { availableAt: new Date() } });
      await processOutboundQueue(admin.id);
      assert.equal((await db.outboundMessage.findUniqueOrThrow({ where: { id: row.deliveryJobId! } })).status, 'CANCELLED');
      await db.conversation.update({ where: { id: ticket.id }, data: { deletedAt: new Date() } });
      assert.deepEqual(await feedback.publicFeedback(expiredToken), { state: 'unavailable' });
      assert.deepEqual(await feedback.publicFeedback('invalid'), { state: 'unavailable' });
    });
    await t.test('actual inbound SMS sender is preferred to the primary contact', async () => {
      await db.user.update({ where: { id: customer.id }, data: { phone: '05320000001' } });
      const ticket = await conversation(customer.id, { channel: 'SMS' });
      await db.activityLog.create({ data: { userId: customer.id, entityId: ticket.id, action: 'conversation.sms_received', metadata: { senderPhone: '905320000002' } } });
      await resolve(ticket.id);
      const row = await db.ticketFeedback.findUniqueOrThrow({ where: { conversationId: ticket.id }, include: { deliveryJob: true } });
      assert.equal(row.deliveryChannel, 'SMS');
      assert.equal((row.deliveryJob!.payload as { recipient: { phone: string } }).recipient.phone, '905320000002');
    });
    await t.test('public HTTP endpoints disable caching and do not need a login', async () => {
      const { app } = await import('../src/app.js');
      const oldLicense = env.LICENSE_ENABLED; env.LICENSE_ENABLED = false;
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>(resolve => server.once('listening', resolve));
      try {
        const address = server.address() as { port: number };
        const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/public/feedback/${token}`);
        assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
        const result = await response.json() as { data: Record<string, unknown> };
        assert.equal(result.data.state, 'submitted'); assert.equal('answer' in result.data, false);
        assert.equal('tokenHash' in result.data, false);
      } finally { env.LICENSE_ENABLED = oldLicense; await new Promise<void>(resolve => server.close(() => resolve())); }
    });
  } finally {
    db.$transaction = originalTransaction as typeof db.$transaction;
    await db.ticketFeedback.deleteMany({ where: { conversationId: { in: conversations } } });
    await db.activityLog.deleteMany({ where: { entityId: { in: conversations } } });
    await db.notification.deleteMany({ where: { conversationId: { in: conversations } } });
    await db.outboundMessage.deleteMany({ where: { conversationId: { in: conversations } } });
    await db.conversationMessage.deleteMany({ where: { conversationId: { in: conversations } } });
    await db.conversationAssignee.deleteMany({ where: { conversationId: { in: conversations } } });
    await db.conversation.deleteMany({ where: { id: { in: conversations } } });
    await db.departmentAgent.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.department.deleteMany({ where: { id: { in: [dept.id, otherDept.id] } } });
    await db.$disconnect();
  }
});
