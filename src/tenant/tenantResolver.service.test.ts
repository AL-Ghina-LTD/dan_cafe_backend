import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { DAN_CAFE_ORGANIZATION_SLUG } from './constants';
import { TenantResolutionError } from './errors';
import { resolveTenant } from './tenantResolver.service';

const DAN_CAFE_ORG_ID = '3d01f6ff-e90e-4981-84e1-b5533f7c5615';

type MockPrisma = Pick<
  OrganizationPrismaClient,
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
    const mockPrisma = {
      organization: {
        findUnique: async ({ where }: { where: { slug: string } }) =>
          where.slug === DAN_CAFE_ORGANIZATION_SLUG ? activeOrganization() : null,
      },
      organizationDomain: { findFirst: async () => null },
    } as unknown as MockPrisma;

    const tenant = await resolveTenant(
      {
        trustedHostname: 'localhost',
        developmentSlugHeader: DAN_CAFE_ORGANIZATION_SLUG,
        allowDevelopmentSlugHeader: true,
      },
      { prisma: mockPrisma as OrganizationPrismaClient },
    );

    assert.equal(tenant.organizationSlug, DAN_CAFE_ORGANIZATION_SLUG);
    assert.equal(tenant.organizationId, DAN_CAFE_ORG_ID);
    assert.equal(tenant.resolutionSource, 'development-slug-header');
    assert.equal(tenant.organizationPrisma, mockPrisma);
  });

  it('requires a tenant identifier in development when hostname is absent', async () => {
    const mockPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: { findFirst: async () => null },
    } as unknown as MockPrisma;

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: null,
            developmentSlugHeader: null,
            allowDevelopmentSlugHeader: true,
          },
          { prisma: mockPrisma as OrganizationPrismaClient },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_IDENTIFIER_REQUIRED');
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
  });

  it('rejects unknown organization slug in development', async () => {
    const mockPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: { findFirst: async () => null },
    } as unknown as MockPrisma;

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: null,
            developmentSlugHeader: 'unknown-brand',
            allowDevelopmentSlugHeader: true,
          },
          { prisma: mockPrisma as OrganizationPrismaClient },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_NOT_FOUND');
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });

  it('rejects unknown hostname in production mode', async () => {
    const mockPrisma = {
      organization: { findUnique: async () => null },
      organizationDomain: { findFirst: async () => null },
    } as unknown as MockPrisma;

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: 'api.unknown.example',
            developmentSlugHeader: DAN_CAFE_ORGANIZATION_SLUG,
            allowDevelopmentSlugHeader: false,
          },
          { prisma: mockPrisma as OrganizationPrismaClient },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_NOT_FOUND');
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });

  it('rejects inactive organization for an active domain', async () => {
    const mockPrisma = {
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
    } as unknown as MockPrisma;

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: 'api.dan-cafe.local',
            developmentSlugHeader: null,
            allowDevelopmentSlugHeader: false,
          },
          { prisma: mockPrisma as OrganizationPrismaClient },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_ORGANIZATION_INACTIVE');
        assert.equal(error.statusCode, 403);
        return true;
      },
    );
  });

  it('rejects disabled API domain', async () => {
    const mockPrisma = {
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
    } as unknown as MockPrisma;

    await assert.rejects(
      () =>
        resolveTenant(
          {
            trustedHostname: 'api.dan-cafe.local',
            developmentSlugHeader: null,
            allowDevelopmentSlugHeader: false,
          },
          { prisma: mockPrisma as OrganizationPrismaClient },
        ),
      (error: unknown) => {
        assert.ok(error instanceof TenantResolutionError);
        assert.equal(error.code, 'TENANT_DOMAIN_DISABLED');
        assert.equal(error.statusCode, 403);
        return true;
      },
    );
  });

  it('uses the shared prisma client on the tenant context', async () => {
    const sharedPrisma = {
      organization: {
        findUnique: async () => activeOrganization(),
      },
      organizationDomain: { findFirst: async () => null },
    } as unknown as OrganizationPrismaClient;

    const tenant = await resolveTenant(
      {
        trustedHostname: null,
        developmentSlugHeader: DAN_CAFE_ORGANIZATION_SLUG,
        allowDevelopmentSlugHeader: true,
      },
      { prisma: sharedPrisma },
    );

    assert.equal(tenant.organizationPrisma, sharedPrisma);
  });
});