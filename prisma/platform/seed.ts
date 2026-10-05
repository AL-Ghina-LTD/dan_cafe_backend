import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client-platform';
import { Pool } from 'pg';

/** Stable tenant slug ù idempotent seed key (unique in `organizations.slug`). */
export const DAN_CAFE_ORGANIZATION_SLUG = 'dan-cafe';

/**
 * Development API hostname for Dan Cafe (production hostname TBD ù not a real public domain).
 * Used for platform tenant resolution testing until DNS is confirmed.
 */
export const DAN_CAFE_API_HOSTNAME_DEV = 'api.dan-cafe.local';

const platformDatabaseUrl = process.env.PLATFORM_DATABASE_URL;
if (!platformDatabaseUrl) {
  throw new Error('PLATFORM_DATABASE_URL must be set to seed the platform database');
}

const pool = new Pool({ connectionString: platformDatabaseUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main(): Promise<void> {
  const organization = await prisma.organization.upsert({
    where: { slug: DAN_CAFE_ORGANIZATION_SLUG },
    create: {
      slug: DAN_CAFE_ORGANIZATION_SLUG,
      legalName: 'Dan Cafe',
      displayName: 'Dan Cafe',
      defaultLocale: 'ar-SA',
      defaultTimezone: 'Asia/Riyadh',
      defaultCurrencyCode: 'SAR',
      status: 'ACTIVE',
    },
    update: {},
  });

  const domain = await prisma.organizationDomain.upsert({
    where: { hostname: DAN_CAFE_API_HOSTNAME_DEV },
    create: {
      organizationId: organization.id,
      hostname: DAN_CAFE_API_HOSTNAME_DEV,
      isPrimary: true,
      purpose: 'API',
      status: 'ACTIVE',
    },
    update: {},
  });

  console.log(
    JSON.stringify({
      action: 'platform_seed_organization',
      slug: organization.slug,
      id: organization.id,
      displayName: organization.displayName,
      status: organization.status,
      createdAt: organization.createdAt.toISOString(),
      updatedAt: organization.updatedAt.toISOString(),
    }),
  );

  console.log(
    JSON.stringify({
      action: 'platform_seed_organization_domain',
      hostname: domain.hostname,
      organizationId: domain.organizationId,
      purpose: domain.purpose,
      status: domain.status,
      isPrimary: domain.isPrimary,
    }),
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
    await pool.end();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    await pool.end();
    process.exit(1);
  });
