import type { PrismaClient as PlatformPrismaClient } from '@prisma/client-platform';

import {
  ACTIVE_ORGANIZATION_STATUS,
  DAN_CAFE_ORGANIZATION_SLUG,
} from './constants';
import { TenantResolutionError } from './errors';
import { normalizeHostname } from './hostname';
import type { OrganizationPrismaRegistry } from './organizationPrismaRegistry';
import type { TenantContext } from './types';

export interface TenantResolverInput {
  trustedHostname: string | null;
  developmentSlugHeader: string | null;
  allowDevelopmentSlugHeader: boolean;
}

export interface TenantResolverDeps {
  platformPrisma: PlatformPrismaClient;
  registry: OrganizationPrismaRegistry;
}

function assertOrganizationActive(
  organization: {
    status: string;
    deletedAt: Date | null;
    slug: string;
  },
): void {
  if (organization.deletedAt !== null) {
    throw new TenantResolutionError(
      'TENANT_ORGANIZATION_INACTIVE',
      403,
      'Organization is not available',
    );
  }
  if (organization.status !== ACTIVE_ORGANIZATION_STATUS) {
    throw new TenantResolutionError(
      'TENANT_ORGANIZATION_INACTIVE',
      403,
      'Organization is not active',
    );
  }
}

function normalizeSlug(raw: string | null): string | null {
  if (!raw) {
    return null;
  }
  const slug = raw.trim().toLowerCase();
  if (!slug || slug.length > 64) {
    return null;
  }
  return slug;
}

async function resolveByDevelopmentSlug(
  slug: string,
  deps: TenantResolverDeps,
): Promise<TenantContext> {
  const organization = await deps.platformPrisma.organization.findUnique({
    where: { slug },
  });

  if (!organization) {
    throw new TenantResolutionError(
      'TENANT_NOT_FOUND',
      404,
      'Organization not found',
    );
  }

  assertOrganizationActive(organization);

  const organizationPrisma = await deps.registry.getClient(
    organization.id,
    organization.slug,
  );

  return {
    organizationId: organization.id,
    organizationSlug: organization.slug,
    resolutionSource: 'development-slug-header',
    organizationPrisma,
  };
}

async function resolveByHostname(
  hostname: string,
  deps: TenantResolverDeps,
): Promise<TenantContext> {
  const normalized = normalizeHostname(hostname);
  if (!normalized) {
    throw new TenantResolutionError(
      'TENANT_NOT_FOUND',
      404,
      'Unknown organization domain',
    );
  }

  const domain = await deps.platformPrisma.organizationDomain.findFirst({
    where: {
      hostname: normalized,
      purpose: 'API',
    },
    include: { organization: true },
  });

  if (!domain) {
    throw new TenantResolutionError(
      'TENANT_NOT_FOUND',
      404,
      'Unknown organization domain',
    );
  }

  if (domain.status !== 'ACTIVE') {
    throw new TenantResolutionError(
      'TENANT_DOMAIN_DISABLED',
      403,
      'Organization domain is disabled',
    );
  }

  assertOrganizationActive(domain.organization);

  const organizationPrisma = await deps.registry.getClient(
    domain.organization.id,
    domain.organization.slug,
  );

  return {
    organizationId: domain.organization.id,
    organizationSlug: domain.organization.slug,
    resolutionSource: 'hostname',
    hostname: normalized,
    organizationPrisma,
  };
}

/**
 * Resolve tenant from trusted hostname (production) or dev slug header (local only).
 * Never falls back to a default organization.
 */
export async function resolveTenant(
  input: TenantResolverInput,
  deps: TenantResolverDeps,
): Promise<TenantContext> {
  const slug = normalizeSlug(input.developmentSlugHeader);

  if (input.allowDevelopmentSlugHeader && slug) {
    return resolveByDevelopmentSlug(slug, deps);
  }

  if (input.allowDevelopmentSlugHeader && !input.trustedHostname) {
    throw new TenantResolutionError(
      'TENANT_IDENTIFIER_REQUIRED',
      400,
      'Tenant identifier required: use API hostname or X-Organization-Slug in development',
    );
  }

  if (!input.trustedHostname) {
    throw new TenantResolutionError(
      'TENANT_NOT_FOUND',
      404,
      'Unknown organization domain',
    );
  }

  return resolveByHostname(input.trustedHostname, deps);
}

/** Convenience for tests — Dan Cafe dev slug resolution. */
export const DEV_DAN_CAFE_SLUG = DAN_CAFE_ORGANIZATION_SLUG;
