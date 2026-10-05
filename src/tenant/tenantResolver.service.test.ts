import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as PlatformPrismaClient } from '@prisma/client-platform';

import { DAN_CAFE_ORGANIZATION_SLUG } from './constants';
import { TenantResolutionError } from './errors';
import type { OrganizationDatabaseResolver } from './organizationDatabaseResolver';
import { OrganizationPrismaRegistry } from './organizationPrismaRegistry';
import { resolveTenant } from './tenantResolver.service';

const DAN_CAFE_ORG_ID = '3d01f6ff-e90e-4981-84e1-b5533f7c5615';

class StubResolver implements OrganizationDatabaseResolver {
  async resolve() {
    const connectionString =
      process.env.ORGANIZATION_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5433/dan_cafe?schema=public';
    return { connectionString };
  }
}

function createRegistry() {
  return new OrganizationPrismaRegistry(new StubResolver());
}

type MockPlatform = Pick<
  PlatformPrismaClient,
  'organization' | 'organizationDomain'
>;

function activeOrganization(overrides?: Partial<{ status: string; deletedAt: Date | null }>) {
  return {
    id: DAN_CAFE_ORG_ID,
    slug: DAN_CAFE_ORGANIZATION_SLUG,
    legalName: 'Dan Cafe',
    displayName: 'Dan Cafe',
    defaultLocale: 'ar-SA',
    defaultTimezone: 'Asia/Riyadh',
    defaultCurrencyCode: 'SAR',
    status: overrides?.status ?? 'ACTIVE',
    contactEmail: null,
    logoUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: overrides?.deletedAt ?? null,
  };
}

describe('resolveTenant', () => {
  it('resolves Dan Cafe in development via X-Organization-Slug', async () => {
    const platformPrisma = {
      organization: {
        findUnique: async ({ where }: { where: { slug: string } }) =>
          where.slug === DAN_CAFE_ORGANIZATION_SLUG ? activeOrganization() : null,
      },
      organizationDomain: { findFirst: async () => null },
    } as unknown as PlatformPrismaClient;

    const registry = createRegistry();
    const tenant = await resolveTenant(
      {
        trustedHostname: 'localhost',
        developmentSlugHeader: DAN_CAFE_ORGANIZATION_SLUG,
        allowDevelopmentSlugHeader: true,
      },
      { platformPrisma, registry },
    );

    assert.equal(tenant.organizationSlug, DAN_CAFE_ORGANIZATION_SLUG);
    assert.equal(tenant.organizationId, DAN_CAFE_ORG_ID);
    assert.equal(tenant.resolutionSource, 'development-slug-header');

    await registry.disconnectAll();
  });

  it('requires a tenant identifier in development when hostname is absent', async () => {
    const platformPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: { findFirst: async () => null },
    } as unknown as PlatformPrismaClient;

    const registry = createRegistry();

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: null,
            developmentSlugHeader: null,
            allowDevelopmentSlugHeader: true,
          },
          { platformPrisma, registry },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_IDENTIFIER_REQUIRED');
        assert.equal(error.statusCode, 400);
        return true;
      },
    );

    await registry.disconnectAll();
  });

  it('rejects unknown organization slug in development', async () => {
    const platformPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: { findFirst: async () => null },
    } as unknown as PlatformPrismaClient;

    const registry = createRegistry();

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: null,
            developmentSlugHeader: 'unknown-brand',
            allowDevelopmentSlugHeader: true,
          },
          { platformPrisma, registry },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_NOT_FOUND');
        assert.equal(error.statusCode, 404);
        return true;
      },
    );

    await registry.disconnectAll();
  });

  it('rejects unknown hostname in production mode', async () => {
    const platformPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: { findFirst: async () => null },
    } as unknown as PlatformPrismaClient;

    const registry = createRegistry();

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: 'api.unknown.example',
            developmentSlugHeader: DAN_CAFE_ORGANIZATION_SLUG,
            allowDevelopmentSlugHeader: false,
          },
          { platformPrisma, registry },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_NOT_FOUND');
        assert.equal(error.statusCode, 404);
        return true;
      },
    );

    await registry.disconnectAll();
  });

  it('rejects inactive organization for an active domain', async () => {
    const platformPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: {
        findFirst: async () => ({
          id: 'domain-id',
          organizationId: DAN_CAFE_ORG_ID,
          hostname: 'api.dan-cafe.local',
          isPrimary: true,
          purpose: 'API' as const,
          status: 'ACTIVE' as const,
          createdAt: new Date(),
          updatedAt: new Date(),
          organization: activeOrganization({ status: 'SUSPENDED' }),
        }),
      },
    } as unknown as PlatformPrismaClient;

    const registry = createRegistry();

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: 'api.dan-cafe.local',
            developmentSlugHeader: null,
            allowDevelopmentSlugHeader: false,
          },
          { platformPrisma, registry },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_ORGANIZATION_INACTIVE');
        assert.equal(error.statusCode, 403);
        return true;
      },
    );

    await registry.disconnectAll();
  });

  it('rejects disabled API domain', async () => {
    const platformPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: {
        findFirst: async () => ({
          id: 'domain-id',
          organizationId: DAN_CAFE_ORG_ID,
          hostname: 'api.dan-cafe.local',
          isPrimary: true,
          purpose: 'API' as const,
          status: 'DISABLED' as const,
          createdAt: new Date(),
          updatedAt: new Date(),
          organization: activeOrganization(),
        }),
      },
    } as unknown as PlatformPrismaClient;

    const registry = createRegistry();

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: 'api.dan-cafe.local',
            developmentSlugHeader: null,
            allowDevelopmentSlugHeader: false,
          },
          { platformPrisma, registry },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_DOMAIN_DISABLED');
        assert.equal(error.statusCode, 403);
        return true;
      },
    );

    await registry.disconnectAll();
  });
});
