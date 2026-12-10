import type { PrismaClient } from '@prisma/client-organization';

/** Stable tenant slug — must match JWT / client headers (`dan-cafe`). */
export const DAN_CAFE_ORGANIZATION_SLUG = 'dan-cafe';

/** Local API hostname for tenant resolution in development. */
export const DAN_CAFE_API_HOSTNAME_DEV = 'api.dan-cafe.local';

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

/** Idempotent Dan Cafe organization row + API domain hostnames for tenant resolution. */
export async function seedTenantIdentity(prisma: PrismaClient): Promise<void> {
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
      action: 'seed_tenant_organization',
      slug: organization.slug,
      id: organization.id,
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
        action: 'seed_tenant_organization_domain',
        hostname: domain.hostname,
        organizationId: domain.organizationId,
      }),
    );
  }
}