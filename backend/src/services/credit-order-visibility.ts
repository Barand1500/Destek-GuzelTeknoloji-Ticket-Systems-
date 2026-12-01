import type { Prisma } from '../generated/prisma/client.js';

// Checkout drafts stay available to payment callbacks without appearing in history.
export const visibleCreditOrderWhere: Prisma.CreditOrderWhereInput = {
  OR: [
    { status: { not: 'PENDING' } },
    { paymentAttempts: { some: {} } },
  ],
};
