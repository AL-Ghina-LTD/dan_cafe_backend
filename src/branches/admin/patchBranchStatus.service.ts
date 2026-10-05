import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus } from '@prisma/client-organization';

import { toBranchPublic, type BranchPublic } from '../branchDto';
import { BranchError } from '../errors';
import { parseBranchIdParam } from '../parseBranchId';

export interface PatchBranchStatusInput {
  organizationPrisma: OrganizationPrismaClient;
  branchIdParam: string;
  status: BranchStatus;
}

export async function patchBranchStatus(
  input: PatchBranchStatusInput,
): Promise<BranchPublic> {
  const branchId = parseBranchIdParam(input.branchIdParam);

  const branch = await input.organizationPrisma.branch.update({
    where: { id: branchId },
    data: { status: input.status },
    include: {
      openingHours: { orderBy: { dayOfWeek: 'asc' } },
    },
  }).catch((error: unknown) => {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2025'
    ) {
      throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
    }
    throw error;
  });

  return toBranchPublic(branch);
}
