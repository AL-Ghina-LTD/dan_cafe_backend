import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

export type BusinessConfigAuditPublic = {
  id: string;
  configKey: string;
  previousValue: unknown;
  newValue: unknown;
  changedAt: string;
  changedBy: {
    userId: string | null;
    fullName: string | null;
  };
};

export async function listBusinessConfigAudits(input: {
  organizationPrisma: OrganizationPrismaClient;
  page?: number;
  limit?: number;
  configKey?: string;
}): Promise<{
  items: BusinessConfigAuditPublic[];
  page: number;
  limit: number;
  total: number;
}> {
  const page = input.page && input.page > 0 ? input.page : 1;
  const limit = input.limit && input.limit > 0 ? Math.min(input.limit, 50) : 20;
  const skip = (page - 1) * limit;

  const where = input.configKey?.trim()
    ? { configKey: input.configKey.trim() }
    : undefined;

  const [total, rows] = await Promise.all([
    input.organizationPrisma.businessConfigurationAudit.count({ where }),
    input.organizationPrisma.businessConfigurationAudit.findMany({
      where,
      orderBy: { changedAt: 'desc' },
      skip,
      take: limit,
      include: {
        changedBy: {
          select: { id: true, fullName: true },
        },
      },
    }),
  ]);

  return {
    page,
    limit,
    total,
    items: rows.map((row) => ({
      id: row.id,
      configKey: row.configKey,
      previousValue: row.previousValueJson,
      newValue: row.newValueJson,
      changedAt: row.changedAt.toISOString(),
      changedBy: {
        userId: row.changedByUserId,
        fullName: row.changedBy?.fullName ?? null,
      },
    })),
  };
}
