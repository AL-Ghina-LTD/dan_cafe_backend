import { DAN_CAFE_ORGANIZATION_SLUG } from './constants';
import { TenantResolutionError } from './errors';

export interface OrganizationDatabaseConnectionConfig {
  connectionString: string;
}

export interface OrganizationDatabaseResolverParams {
  organizationId: string;
  organizationSlug: string;
}

/**
 * Resolves org DB connection metadata for the registry.
 * Production will use platform `organization_database_configs` + secret refs.
 */
export interface OrganizationDatabaseResolver {
  resolve(
    params: OrganizationDatabaseResolverParams,
  ): Promise<OrganizationDatabaseConnectionConfig>;
}

/**
 * Local V1: map known slugs to env URLs (Dan Cafe ? ORGANIZATION_DATABASE_URL).
 */
export class EnvOrganizationDatabaseResolver implements OrganizationDatabaseResolver {
  async resolve({
    organizationSlug,
  }: OrganizationDatabaseResolverParams): Promise<OrganizationDatabaseConnectionConfig> {
    if (organizationSlug === DAN_CAFE_ORGANIZATION_SLUG) {
      const connectionString =
        process.env.ORGANIZATION_DATABASE_URL ?? process.env.DATABASE_URL;
      if (!connectionString) {
        throw new TenantResolutionError(
          'TENANT_DATABASE_NOT_CONFIGURED',
          503,
          'Organization database is not configured for this environment',
        );
      }
      return { connectionString };
    }

    throw new TenantResolutionError(
      'TENANT_DATABASE_NOT_CONFIGURED',
      503,
      `Organization database is not configured for slug "${organizationSlug}"`,
    );
  }
}
