import 'dotenv/config';

import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client-organization';

import { ORGANIZATION_ROLE_KEYS } from '../../src/modules/auth/roles/organizationRoleKeys';
import { ensureCustomerMembership } from '../../src/modules/membership/createCustomerMembership.service';

/**
 * Idempotent backfill: one membership per CUSTOMER user without a row.
 * Never logs membership tokens.
 */
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL;
  if (!connectionString?.trim()) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const customerRole = await prisma.role.findUnique({
      where: { key: ORGANIZATION_ROLE_KEYS.CUSTOMER },
      select: { id: true },
    });
    if (!customerRole) {
      throw new Error('CUSTOMER role is not configured');
    }

    const customers = await prisma.organizationUser.findMany({
      where: {
        deletedAt: null,
        userRoles: { some: { roleId: customerRole.id } },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });

    let created = 0;
    let skipped = 0;

    for (const customer of customers) {
      const before = await prisma.customerMembership.findUnique({
        where: { customerUserId: customer.id },
        select: { id: true },
      });
      if (before) {
        skipped += 1;
        continue;
      }
      await ensureCustomerMembership(prisma, customer.id);
      created += 1;
    }

    console.log(
      JSON.stringify({
        action: 'membership_backfill_complete',
        customersScanned: customers.length,
        membershipsCreated: created,
        skippedExisting: skipped,
      }),
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ action: 'membership_backfill_failed', message: String(error) }));
  process.exit(1);
});
