import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/config/db.js';
import type { Actor } from '../src/types/express.js';
import { permissionGroups, templatePermissions } from '../src/services/permissions.js';
import { salesAdminCatalog, saveSalesSettings } from '../src/services/credit-store.service.js';
import { getPaymentSettings, savePaymentSettings } from '../src/services/payment-settings.service.js';
import { listCurrencies, saveCurrency } from '../src/services/currencies.service.js';
import { screenPermission, permissionHome } from '../../frontend/src/features/auth/permissions.ts';
import { approveBankTransfer, rejectBankTransfer } from '../src/services/bank-transfer.service.js';
import { rejectCreditRefundRequest } from '../src/services/credit-refund-requests.service.js';
import { checkPaymentReview } from '../src/services/payment-operations.service.js';
import { startPaymentReversal } from '../src/services/payment-reversals.service.js';

const actor = (permissions: string[]): Actor => ({ id: 'permissions-test', name: 'Test', email: '', role: 'AGENT', departmentIds: [], sessionId: 'test', accessRole: { id: 'test-role', name: 'Test', scope: 'ALL', permissions } });
const forbidden = (error: unknown) => (error as { statusCode?: number; code?: string }).code === 'FORBIDDEN';

test('finance screens have independent catalog, route and backend permissions', async () => {
  try {
    for (const resource of ['creditSales', 'payments', 'currencies']) {
      const group = permissionGroups.find(group => group.id === resource);
      assert.ok(group, `${resource} must appear in the role editor`);
      assert.deepEqual(Object.keys(group.actions), ['view', 'update']);
      assert.ok(templatePermissions('ADMIN').includes(`${resource}.view`));
      assert.equal(templatePermissions('AGENT').includes(`${resource}.view`), false);
    }
    const screens = [
      { resource: 'creditSales', path: 'credit-sales', read: salesAdminCatalog, write: (user: Actor) => saveSalesSettings(user, {} as never) },
      { resource: 'payments', path: 'settings/payments', read: getPaymentSettings, write: (user: Actor) => savePaymentSettings(user, {}) },
      { resource: 'currencies', path: 'settings/currencies', read: listCurrencies, write: (user: Actor) => saveCurrency(user, {}) },
    ];
    await db.systemSettings.upsert({ where: { id: 'currencies' }, create: { id: 'currencies', companyName: 'Test', roleTemplates: [{ code: 'TRY', name: 'Türk Lirası', rateType: 'ForexSelling', autoUpdate: false, rate: '1', apiUrl: '', isActive: true }] }, update: { roleTemplates: [{ code: 'TRY', name: 'Türk Lirası', rateType: 'ForexSelling', autoUpdate: false, rate: '1', apiUrl: '', isActive: true }] } });
    for (const screen of screens) {
      const reader = actor([`${screen.resource}.view`]);
      assert.equal(screenPermission(`/agent/${screen.path}`), `${screen.resource}.view`);
      assert.equal(permissionHome({ ...reader, accessRole: { ...reader.accessRole!, permissions: [`${screen.resource}.view`] } }), `/agent/${screen.path}`);
      await screen.read(reader);
      await assert.rejects(() => screen.write(reader), forbidden);
      await assert.rejects(() => screen.write(actor([`${screen.resource}.view`, `${screen.resource}.update`])), error => !forbidden(error));
      await assert.rejects(() => screen.read(actor(['integrations.view', 'integrations.update'])), forbidden);
      for (const other of screens.filter(other => other !== screen)) await assert.rejects(() => other.read(reader), forbidden);
    }
    for (const screen of screens) await assert.rejects(() => screen.read({ ...actor([`${screen.resource}.view`]), role: 'CUSTOMER' }), forbidden);
    const missingId = '00000000-0000-4000-8000-000000000000';
    for (const write of [
      (user: Actor) => approveBankTransfer(user, missingId),
      (user: Actor) => rejectBankTransfer(user, missingId, {}),
      (user: Actor) => rejectCreditRefundRequest(user, missingId, { reason: 'Test reason' }),
      (user: Actor) => checkPaymentReview(user, missingId),
      (user: Actor) => startPaymentReversal(user, missingId, {}),
    ]) {
      await assert.rejects(() => write(actor(['creditSales.view'])), forbidden);
      await assert.rejects(() => write(actor(['payments.view', 'payments.update'])), forbidden);
      await assert.rejects(() => write(actor(['creditSales.view', 'creditSales.update'])), error => !forbidden(error));
    }
  } finally {
    await db.$disconnect();
  }
});
