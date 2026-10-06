import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { toBranchPublic, type BranchPublic } from '../branchDto';
import { assertCanListAdminBranches } from './adminBranchAccess';

const openingHoursInclude = {
  openingHours: {
    orderBy: { dayOfWeek: 'asc' as const },
  },
};

export interface ListAdminBranchesInput {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
}

export interface ListAdminBranchesResult {
  branches: BranchPublic[];
}

export async function listAdminBranches(
  input: ListAdminBranchesInput,
): Promise<ListAdminBranchesResult> {
  assertCanListAdminBranches(input.staff);

  const where =
    input.staff.isOrganizationAdmin === true
      ? {}
      : { id: { in: input.staff.assignedBranchIds } };

  const rows = await input.organizationPrisma.branch.findMany({
    where,
    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }, { createdAt: 'asc' }],
    include: openingHoursInclude,
  });

  return {
    branches: rows.map(toBranchPublic),
  };
}
