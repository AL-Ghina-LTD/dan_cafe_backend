import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { toBranchPublic, type BranchPublic } from '../branchDto';
import { BranchError } from '../errors';
import { parseBranchIdParam } from '../parseBranchId';
import { assertCanUpdateBranch } from './adminBranchAccess';
import { type UpdateBranchPayload } from './branchInput';

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}

export interface UpdateBranchInput {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchIdParam: string;
  payload: UpdateBranchPayload;
}

export async function updateBranch(input: UpdateBranchInput): Promise<BranchPublic> {
  const branchId = parseBranchIdParam(input.branchIdParam);
  assertCanUpdateBranch(input.staff, branchId);

  const existing = await input.organizationPrisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true },
  });
  if (!existing) {
    throw new BranchError('BRANCH_NOT_FOUND', 404, 'Branch not found');
  }

  const data: Record<string, unknown> = { ...input.payload };
  delete data.openingHours;

  try {
    const branch = await input.organizationPrisma.$transaction(async (tx) => {
      if (input.payload.openingHours) {
        await tx.branchOpeningHour.deleteMany({ where: { branchId } });
        await tx.branchOpeningHour.createMany({
          data: input.payload.openingHours.map((hour) => ({
            branchId,
            dayOfWeek: hour.dayOfWeek,
            isClosed: hour.isClosed,
            openTime: hour.openTime ?? undefined,
            closeTime: hour.closeTime ?? undefined,
          })),
        });
      }

      return tx.branch.update({
        where: { id: branchId },
        data,
        include: {
          openingHours: { orderBy: { dayOfWeek: 'asc' } },
        },
      });
    });

    return toBranchPublic(branch);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new BranchError(
        'BRANCH_CODE_ALREADY_EXISTS',
        409,
        'A branch with this code already exists',
      );
    }
    throw error;
  }
}
