import { Prisma } from '../generated/prisma/client.js';
import { db } from '../config/db.js';
import { canonicalPhone } from './inbound-phone-matching.js';

// Match legacy display formats in SQL without loading unrelated tickets into memory.
// Keep these rules identical to canonicalPhone; parameters never become SQL identifiers.
function normalizedPhone(column: Prisma.Sql) {
  const digits = Prisma.sql`REGEXP_REPLACE(COALESCE(${column}, ''), '[^0-9]', '')`;
  return Prisma.sql`CASE
    WHEN LEFT(${digits}, 2) = '00' THEN SUBSTRING(${digits}, 3)
    WHEN LEFT(${digits}, 1) = '0' AND LENGTH(${digits}) = 11 THEN CONCAT('90', SUBSTRING(${digits}, 2))
    WHEN LEFT(${digits}, 1) = '5' AND LENGTH(${digits}) = 10 THEN CONCAT('90', ${digits})
    ELSE ${digits} END`;
}

export async function formPhoneConversationIds(phone: string, firstOnly = false) {
  const normalized = canonicalPhone(phone);
  if (!normalized) return [];
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT c.id FROM Conversation c
    JOIN User u ON u.id = c.customerId
    LEFT JOIN FormRequest f ON f.conversationId = c.id
    WHERE c.deletedAt IS NULL AND u.deletedAt IS NULL AND u.isActive = true
      AND (${normalizedPhone(Prisma.sql`f.phone`)} = ${normalized}
        OR ${normalizedPhone(Prisma.sql`u.phone`)} = ${normalized})
    ORDER BY c.createdAt ASC, c.id ASC
    ${firstOnly ? Prisma.sql`LIMIT 1` : Prisma.empty}
  `);
  return rows.map(row => row.id);
}
