import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import { toBranchPublic, type BranchPublic } from '../branchDto';
import { BranchError } from '../errors';
import { type CreateBranchPayload } from './branchInput';

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}

export interface CreateBranchInput {
  organizationPrisma: OrganizationPrismaClient;
  payload: CreateBranchPayload;
}

export async function createBranch(input: CreateBranchInput): Promise<BranchPublic> {
  try {
    const branch = await input.organizationPrisma.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          code: input.payload.code,
          nameEn: input.payload.nameEn,
          nameAr: input.payload.nameAr,
          descriptionEn: input.payload.descriptionEn,
          descriptionAr: input.payload.descriptionAr,
          phone: input.payload.phone,
          email: input.payload.email,
          addressEn: input.payload.addressEn,
          addressAr: input.payload.addressAr,
          cityEn: input.payload.cityEn,
          cityAr: input.payload.cityAr,
          latitude: input.payload.latitude,
          longitude: input.payload.longitude,
          timezone: input.payload.timezone,
          status: input.payload.status,
          isPickupEnabled: input.payload.isPickupEnabled,
          cupRewardsEnabled: input.payload.cupRewardsEnabled ?? false,
          sortOrder: input.payload.sortOrder,
          openingHours: {
            create: input.payload.openingHours.map((hour) => ({
              dayOfWeek: hour.dayOfWeek,
              isClosed: hour.isClosed,
              openTime: hour.openTime ?? undefined,
              closeTime: hour.closeTime ?? undefined,
            })),
          },
        },
        include: {
          openingHours: { orderBy: { dayOfWeek: 'asc' } },
        },
      });
      return created;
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
