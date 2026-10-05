import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Pool } from 'pg';

import type { OrganizationDatabaseResolver } from './organizationDatabaseResolver';

type RegistryEntry = {
  client: OrganizationPrismaClient;
  pool: Pool;
};

/**
 * Process-level cache of organization Prisma clients (key = platform organizationId).
 */
export class OrganizationPrismaRegistry {
  private readonly entries = new Map<string, RegistryEntry>();
  private readonly pending = new Map<string, Promise<OrganizationPrismaClient>>();

  constructor(private readonly resolver: OrganizationDatabaseResolver) {}

  getCachedClient(organizationId: string): OrganizationPrismaClient | undefined {
    return this.entries.get(organizationId)?.client;
  }

  async getClient(
    organizationId: string,
    organizationSlug: string,
  ): Promise<OrganizationPrismaClient> {
    const existing = this.entries.get(organizationId);
    if (existing) {
      return existing.client;
    }

    let inFlight = this.pending.get(organizationId);
    if (!inFlight) {
      inFlight = this.createClient(organizationId, organizationSlug);
      this.pending.set(organizationId, inFlight);
    }

    try {
      return await inFlight;
    } finally {
      this.pending.delete(organizationId);
    }
  }

  private async createClient(
    organizationId: string,
    organizationSlug: string,
  ): Promise<OrganizationPrismaClient> {
    const again = this.entries.get(organizationId);
    if (again) {
      return again.client;
    }

    const { connectionString } = await this.resolver.resolve({
      organizationId,
      organizationSlug,
    });

    const pool = new Pool({ connectionString });
    const adapter = new PrismaPg(pool);
    const client = new OrganizationPrismaClient({ adapter });

    this.entries.set(organizationId, { client, pool });
    return client;
  }

  async disconnectAll(): Promise<void> {
    const disconnects: Promise<void>[] = [];
    for (const { client, pool } of this.entries.values()) {
      disconnects.push(
        client.$disconnect().then(
          () => pool.end(),
          () => pool.end(),
        ),
      );
    }
    await Promise.all(disconnects);
    this.entries.clear();
    this.pending.clear();
  }
}
