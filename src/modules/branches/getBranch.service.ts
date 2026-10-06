import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { toBranchPublic, type BranchPublic } from './branchDto';
import { BranchError } from './errors';
import { parseBranchIdParam } from './parseBranchId';

export interface GetActiveBranchInput {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
}

export async function getActiveBranchById(
  input: GetActiveBranchInput,
): Promise<BranchPublic> {
  const branchId = parseBranchIdParam(input.branchIdParam);

  const branch = await input.organizationPrisma.branch.findFirst({
    where: {
      id: branchId,
      status: BranchStatus.ACTIVE,
    },
    include: {
      openingHours: {
        orderBy: { dayOfWeek: 'asc' },
      },
    },
  });

  if (!branch) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  return toBranchPublic(branch);
}
