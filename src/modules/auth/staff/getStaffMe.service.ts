import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { assertStaffSessionUser } from '../session/assertStaffSessionUser';
import { toStaffMeUser, type StaffMeUser } from './staffMeUser';

export type StaffMeBranch = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
};

export interface GetStaffMeInput {
  organizationPrisma: OrganizationPrismaClient;
  userId: string;
  now?: Date;
}

export interface GetStaffMeResult {
  user: StaffMeUser;
  roles: string[];
  branches: StaffMeBranch[];
}

export async function getStaffMe(input: GetStaffMeInput): Promise<GetStaffMeResult> {
  const now = input.now ?? new Date();
  const prisma = input.organizationPrisma;

  const { user, roles } = await prisma.$transaction(async (tx) =>
    assertStaffSessionUser(tx, input.userId, now),
  );

  const assignments = await prisma.staffBranchAssignment.findMany({
    where: { userId: user.id },
    include: {
      branch: {
        select: {
          id: true,
          code: true,
          nameEn: true,
          nameAr: true,
        },
      },
    },
    orderBy: [{ branch: { sortOrder: 'asc' } }, { branch: { nameEn: 'asc' } }],
  });

  const branches: StaffMeBranch[] = assignments.map((row) => ({
    id: row.branch.id,
    code: row.branch.code,
    nameEn: row.branch.nameEn,
    nameAr: row.branch.nameAr,
  }));

  return {
    user: toStaffMeUser(user),
    roles,
    branches,
  };
}
