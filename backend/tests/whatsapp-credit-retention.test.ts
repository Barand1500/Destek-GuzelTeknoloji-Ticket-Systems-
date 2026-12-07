import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { db } from '../src/config/db.js';
import { persistInboundMessage } from '../src/services/integrations.service.js';
import { debitResolution } from '../src/services/agreements.service.js';

test('WhatsApp replies preserve an existing debit and reclosing cannot charge twice', async t => {
  try {
    for (const status of ['CLOSED', 'RESOLVED'] as const) {
      await t.test(status, async () => {
        const suffix = randomUUID();
        const customer = await db.user.create({ data: { name: `Credit retention ${suffix}`, phone: `90555${randomInt(1000000, 9999999)}`, role: 'CUSTOMER', passwordHash: 'test-only' } });
        const department = await db.department.create({ data: { name: `Credit retention ${suffix}` } });
        const staff = await db.user.create({ data: { name: `Credit staff ${suffix}`, role: 'ADMIN', passwordHash: 'test-only' } });
        const actor = { id: staff.id, name: staff.name, email: '', role: 'ADMIN' as const, departmentIds: [], sessionId: 'test' };
        let conversationId: string | undefined;
        try {
          const agreement = await db.agreement.create({ data: { customerId: customer.id, name: 'Paid support', type: 'test', startsOn: new Date(Date.now() - 86400000), endsOn: new Date(Date.now() + 86400000), credits: 10, usedCredits: 3, fee: 0 } });
          const conversation = await db.conversation.create({ data: { subject: 'Paid WhatsApp support', searchSubject: 'paid whatsapp support', channel: 'WHATSAPP', replyChannels: ['WHATSAPP'], customerId: customer.id, assignedAgentId: staff.id, departmentId: department.id, status, resolvedAt: new Date(), ...(status === 'CLOSED' ? { closedAt: new Date() } : {}) } });
          conversationId = conversation.id;
          const charge = await db.creditCharge.create({ data: { conversationId, agreementId: agreement.id, credits: 3, actorId: staff.id } });
          const input = { provider: `test-credit-${suffix}`, externalId: randomUUID(), channel: 'WHATSAPP' as const, sender: { phone: customer.phone! }, body: 'One more question', departmentId: department.id };

          assert.equal(await persistInboundMessage(input), conversationId);
          assert.equal((await db.conversation.findUniqueOrThrow({ where: { id: conversationId } })).status, 'OPEN');
          assert.equal(await db.conversationMessage.count({ where: { conversationId, body: input.body } }), 1);
          assert.equal((await db.agreement.findUniqueOrThrow({ where: { id: agreement.id } })).usedCredits, 3);
          assert.equal((await db.creditCharge.findUniqueOrThrow({ where: { conversationId } })).id, charge.id);

          assert.equal(await persistInboundMessage(input), conversationId);
          await db.$transaction(async tx => {
            await debitResolution(tx, actor, conversation, { credits: 3, agreementId: agreement.id });
            await tx.conversation.update({ where: { id: conversationId }, data: { status: 'CLOSED', closedAt: new Date() } });
          });
          assert.equal((await db.agreement.findUniqueOrThrow({ where: { id: agreement.id } })).usedCredits, 3);
          assert.equal(await db.creditCharge.count({ where: { conversationId } }), 1);
          assert.equal(await db.activityLog.count({ where: { entityId: conversationId, action: 'conversation.credit_returned' } }), 0);
        } finally {
          if (conversationId) {
            await db.notification.deleteMany({ where: { conversationId } });
            await db.creditCharge.deleteMany({ where: { conversationId } });
            await db.externalMessage.deleteMany({ where: { conversationId } });
            await db.conversationMessage.deleteMany({ where: { conversationId } });
            await db.conversation.delete({ where: { id: conversationId } });
          }
          await db.activityLog.deleteMany({ where: { userId: { in: [customer.id, staff.id] } } });
          await db.agreement.deleteMany({ where: { customerId: customer.id } });
          await db.user.deleteMany({ where: { id: { in: [customer.id, staff.id] } } });
          await db.department.delete({ where: { id: department.id } });
        }
      });
    }
  } finally {
    await db.$disconnect();
  }
});
