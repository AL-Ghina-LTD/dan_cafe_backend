import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client-platform';
import { Pool } from 'pg';

/** Stable tenant slug ? idempotent seed key (unique in `organizations.slug`). */
export const DAN_CAFE_ORGANIZATION_SLUG = 'dan-cafe';

/** Local API hostname for tenant resolution in development. */
export const DAN_CAFE_API_HOSTNAME_DEV = 'api.dan-cafe.local';

/** Default API hostnames (purpose API) ? override with PLATFORM_API_HOSTNAMES (comma-separated). */
const DEFAULT_PLATFORM_API_HOSTNAMES = [
  DAN_CAFE_API_HOSTNAME_DEV,
  'dan-cafe-backend-dev.onrender.com',
] as const;

function parsePlatformApiHostnames(): string[] {
  const raw = process.env.PLATFORM_API_HOSTNAMES;
  const fromEnv = raw
    ?.split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const merged = fromEnv?.length ? fromEnv : [...DEFAULT_PLATFORM_API_HOSTNAMES];
  return [...new Set(merged)];
}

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

  const hostnames = parsePlatformApiHostnames();
  for (let index = 0; index < hostnames.length; index += 1) {
    const hostname = hostnames[index]!;
    const domain = await prisma.organizationDomain.upsert({
      where: { hostname },
      create: {
        organizationId: organization.id,
        hostname,
        isPrimary: index === 0,
        purpose: 'API',
        status: 'ACTIVE',
      },
      update: {
        organizationId: organization.id,
        purpose: 'API',
        status: 'ACTIVE',
      },
    });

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
