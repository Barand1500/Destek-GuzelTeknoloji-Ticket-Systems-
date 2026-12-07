import type { Actor } from '../types/express.js';
import { can } from './permissions.js';
import { AppError } from '../utils/errors.js';

export function creditSalesStaff(actor: Actor, edit = false) {
  if (actor.role === 'CUSTOMER' || !can(actor, edit ? 'creditSales.update' : 'creditSales.view')) {
    throw new AppError(403, 'FORBIDDEN', 'Kredi ve paket işlemleri için yetkiniz yok.');
  }
}
