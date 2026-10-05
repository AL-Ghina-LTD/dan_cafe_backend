import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { OrganizationDatabaseResolver } from './organizationDatabaseResolver';
import { OrganizationPrismaRegistry } from './organizationPrismaRegistry';

class StubResolver implements OrganizationDatabaseResolver {
  readonly calls: string[] = [];

  constructor(private readonly connectionString: string) {}

  async resolve(params: { organizationId: string; organizationSlug: string }) {
    this.calls.push(params.organizationId);
    return { connectionString: this.connectionString };
  }
}

describe('OrganizationPrismaRegistry', () => {
  it('reuses the same PrismaClient for the same organizationId', async () => {
    const url =
      process.env.ORGANIZATION_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5433/dan_cafe?schema=public';

    const resolver = new StubResolver(url);
    const registry = new OrganizationPrismaRegistry(resolver);
    const orgId = '3d01f6ff-e90e-4981-84e1-b5533f7c5615';

    const first = await registry.getClient(orgId, 'dan-cafe');
    const second = await registry.getClient(orgId, 'dan-cafe');

    assert.equal(first, second);
    assert.equal(resolver.calls.length, 1);

    await registry.disconnectAll();
  });
});
