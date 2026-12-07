import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db } from '../src/config/db.js';
import { getConversation, listConversations, messages } from '../src/services/conversations.service.js';
import { listSchema } from '../src/validators/index.js';

test('customer conversation responses omit private person fields while staff retains them', async () => {
  const suffix = randomUUID();
  const privateValues = { staffNote: `private-note-${suffix}`, extraPhones: '05321112233', extraEmails: `private-${suffix}@example.invalid` };
  const customer = await db.user.create({ data: { name: 'Privacy customer', role: 'CUSTOMER', passwordHash: 'test', ...privateValues } });
  const staff = await db.user.create({ data: { name: 'Privacy staff', role: 'ADMIN', passwordHash: 'test', ...privateValues } });
  const department = await db.department.create({ data: { name: `Privacy ${suffix}` } });
  let id: string | undefined;
  const actor = (user: typeof customer) => ({ id: user.id, name: user.name, email: '', role: user.role, departmentIds: [department.id], sessionId: 'test' });
  try {
    const conversation = await db.conversation.create({ data: { customerId: customer.id, assignedAgentId: staff.id, departmentId: department.id, subject: 'Privacy test', searchSubject: 'privacy test', channel: 'TICKET', assignees: { create: { userId: staff.id } }, messages: { create: { authorId: staff.id, type: 'AGENT_REPLY', body: 'Public reply' } } } });
    id = conversation.id;
    await db.activityLog.create({ data: { userId: staff.id, action: 'conversation.created', entityType: 'Conversation', entityId: id } });
    for (const response of [await getConversation(actor(customer), id), await listConversations(actor(customer), listSchema.parse({})), await messages(actor(customer), id, 1, 15)]) {
      const json = JSON.stringify(response);
      for (const field of Object.keys(privateValues)) assert.equal(json.includes(`"${field}"`), false, `${field} must not be sent to customers`);
      assert.ok(json.includes('Privacy staff'));
    }
    const staffView = await getConversation(actor(staff), id);
    assert.equal(staffView.customer.staffNote, privateValues.staffNote);
    assert.equal(staffView.assignedAgent?.extraEmails, privateValues.extraEmails);
  } finally {
    await db.activityLog.deleteMany({ where: { userId: { in: [customer.id, staff.id] } } });
    if (id) {
      await db.conversationMessage.deleteMany({ where: { conversationId: id } });
      await db.conversation.delete({ where: { id } });
    }
    await db.user.deleteMany({ where: { id: { in: [customer.id, staff.id] } } });
    await db.department.delete({ where: { id: department.id } });
    await db.$disconnect();
  }
});
