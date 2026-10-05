import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { toBranchPublic, type BranchPublic } from './branchDto';

const openingHoursInclude = {
  openingHours: {
    orderBy: { dayOfWeek: 'asc' as const },
  },
};

export interface ListActiveBranchesInput {
  organizationPrisma: OrganizationPrismaClient;
}

export interface ListActiveBranchesResult {
  branches: BranchPublic[];
}

export async function listActiveBranches(
  input: ListActiveBranchesInput,
): Promise<ListActiveBranchesResult> {
  const rows = await input.organizationPrisma.branch.findMany({
    where: { status: BranchStatus.ACTIVE },
    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }, { createdAt: 'asc' }],
    include: openingHoursInclude,
  });

  return {
    branches: rows.map(toBranchPublic),
  };
}
