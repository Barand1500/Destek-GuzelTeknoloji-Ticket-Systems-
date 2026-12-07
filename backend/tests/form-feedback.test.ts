import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { app } from '../src/app.js';
import { issueFormLink } from '../src/services/form-access.service.js';
import { feedbackTokenHash } from '../src/services/feedback-policy.js';
import { submitPublicFeedback } from '../src/services/feedback.service.js';

test('form tracking authorizes feedback and shares one answer with the email invitation', async () => {
  assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.DATABASE_URL).hostname), 'Local database required');
  const suffix = randomUUID();
  const customer = await db.user.create({ data: { name: 'Form feedback customer', role: 'CUSTOMER', email: `${suffix}@example.invalid`, passwordHash: 'test' } });
  const staff = await db.user.create({ data: { name: 'Form feedback staff', role: 'AGENT', email: `staff-${suffix}@example.invalid`, passwordHash: 'test' } });
  const department = await db.department.create({ data: { name: `Feedback ${suffix}` } });
  const ticket = await db.conversation.create({ data: { subject: 'Form feedback', searchSubject: 'form feedback', channel: 'FORM', status: 'RESOLVED', customerId: customer.id, departmentId: department.id } });
  const publicToken = randomUUID().replaceAll('-', '') + 'abcdefghijk';
  const feedback = await db.ticketFeedback.create({ data: { conversationId: ticket.id, customerId: customer.id, staffId: staff.id, staffName: staff.name, tokenHash: feedbackTokenHash(publicToken), expiresAt: new Date(Date.now() + 60_000) } });
  const link = await db.$transaction(tx => issueFormLink(tx, ticket.id, customer.email!));
  const headers = { 'x-form-token': new URL(link).hash.slice(1), 'Content-Type': 'application/json' };
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/public/form/conversation`;
  try {
    assert.equal((await fetch(`${base}/feedback`)).status, 401);
    assert.equal((await fetch(`${base}/feedback`, { headers: { ...headers, 'x-form-conversation': randomUUID() } })).status, 403);
    const thread = await (await fetch(base, { headers })).json();
    assert.equal(thread.data.feedbackAvailable, true);
    const ready = await (await fetch(`${base}/feedback`, { headers })).json();
    assert.equal(ready.data.state, 'ready');
    assert.equal(ready.data.context.staffName, staff.name);
    const submit = () => fetch(`${base}/feedback`, { method: 'POST', headers, body: JSON.stringify({ rating: 4, comment: 'Form üzerinden' }) });
    assert.equal((await submit()).status, 200);
    assert.equal((await submit()).status, 409);
    await assert.rejects(submitPublicFeedback(publicToken, { rating: 5, comment: '' }));
    const saved = await (await fetch(`${base}/feedback`, { headers })).json();
    assert.equal(saved.data.answer.rating, 4);
    assert.equal(saved.data.answer.comment, 'Form üzerinden');
    assert.equal(await db.ticketFeedback.count({ where: { conversationId: ticket.id } }), 1);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.ticketFeedback.delete({ where: { id: feedback.id } });
    await db.conversation.delete({ where: { id: ticket.id } });
    await db.user.deleteMany({ where: { id: { in: [customer.id, staff.id] } } });
    await db.department.delete({ where: { id: department.id } });
    await db.$disconnect();
  }
});
