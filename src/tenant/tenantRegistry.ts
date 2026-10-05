import { EnvOrganizationDatabaseResolver } from './organizationDatabaseResolver';
import { OrganizationPrismaRegistry } from './organizationPrismaRegistry';

const resolver = new EnvOrganizationDatabaseResolver();

export const organizationPrismaRegistry = new OrganizationPrismaRegistry(resolver);
