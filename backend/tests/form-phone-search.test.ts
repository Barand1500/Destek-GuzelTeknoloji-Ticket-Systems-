import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { db } from '../src/config/db.js';
import { listFormTickets } from '../src/services/form-access.service.js';
import { requestFormLogin } from '../src/services/form-login.service.js';

test('form phone lookup filters in the database and preserves formatted exact matches', async () => {
  const suffix = randomUUID();
  const local = `5${randomInt(100000000, 999999999)}`;
  const canonical = `90${local}`;
  const department = await db.department.create({ data: { name: `Form phone ${suffix}` } });
  const customer = await db.user.create({ data: { name: 'Phone lookup', role: 'CUSTOMER', passwordHash: 'test', phone: `+90 (${local.slice(0, 3)}) ${local.slice(3)}` } });
  const other = await db.user.create({ data: { name: 'Other phone', role: 'CUSTOMER', passwordHash: 'test', phone: `1${canonical}` } });
  const original = db.conversation.findMany;
  const reads: unknown[] = [];
  db.conversation.findMany = ((args: unknown) => { reads.push(args); return original.call(db.conversation, args as never); }) as typeof original;
  try {
    const make = (customerId: string, phone?: string, deletedAt?: Date) => db.conversation.create({ data: { customerId, departmentId: department.id, subject: 'Phone lookup', searchSubject: 'phone lookup', channel: 'FORM', deletedAt, ...(phone ? { formRequest: { create: { email: `${suffix}@example.invalid`, name: 'Phone lookup', phone } } } : {}) } });
    const primary = await make(customer.id);
    const request = await make(other.id, `00${canonical}`);
    await make(other.id);
    await make(customer.id, undefined, new Date());
    for (const phone of [canonical, `0${local}`, local, `+90 ${local}`]) {
      const result = await listFormTickets({ email: null, phone, deliveryChannel: 'SMS' });
      assert.deepEqual(new Set(result.map(ticket => ticket.id)), new Set([primary.id, request.id]));
      assert.equal(JSON.stringify(result).includes('passwordHash'), false);
    }
    assert.ok(reads.every(args => Boolean((args as { where?: { id?: unknown } }).where?.id)), 'phone list must query only matching conversation IDs');
    await db.user.update({ where: { id: customer.id }, data: { isActive: false } });
    assert.deepEqual((await listFormTickets({ email: null, phone: canonical, deliveryChannel: 'SMS' })).map(ticket => ticket.id), [request.id]);
    reads.length = 0;
    assert.deepEqual(await requestFormLogin(undefined, '5999999999', 'SMS'), { found: false });
    assert.equal(reads.length, 0, 'missing phone must not load all conversations');
  } finally {
    db.conversation.findMany = original;
    await db.conversation.deleteMany({ where: { departmentId: department.id } });
    await db.user.deleteMany({ where: { id: { in: [customer.id, other.id] } } });
    await db.department.delete({ where: { id: department.id } });
    await db.$disconnect();
  }
});
