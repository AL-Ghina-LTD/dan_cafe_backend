import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

export type TenantResolutionSource = 'hostname' | 'development-slug-header';

/** Resolved tenant attached to the request after middleware (Step 2F). */
export interface TenantContext {
  organizationId: string;
  organizationSlug: string;
  resolutionSource: TenantResolutionSource;
  /** Trusted hostname when resolution used API domain lookup. */
  hostname?: string;
  /** Org-scoped Prisma — must match resolved tenant only (future JWT binding). */
  organizationPrisma: OrganizationPrismaClient;
}
