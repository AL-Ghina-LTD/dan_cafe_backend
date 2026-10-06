import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { AuthError } from '../../modules/auth/errors';
import {
  hasOrganizationAdminRole,
  hasStaffRole,
} from '../../modules/auth/roles/organizationRoleKeys';
import { assertStaffSessionUser } from '../../modules/auth/session/assertStaffSessionUser';

export type StaffAuthorizationContext = {
  userId: string;
  roles: string[];
  assignedBranchIds: string[];
  isOrganizationAdmin: boolean;
};

export async function loadStaffAuthorizationContext(
  organizationPrisma: OrganizationPrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<StaffAuthorizationContext> {
  const { roles } = await organizationPrisma.$transaction(async (tx) =>
    assertStaffSessionUser(tx, userId, now),
  );

  const assignments = await organizationPrisma.staffBranchAssignment.findMany({
    where: { userId },
    select: { branchId: true },
  });

  return {
    userId,
    roles,
    assignedBranchIds: assignments.map((row) => row.branchId),
    isOrganizationAdmin: hasOrganizationAdminRole(roles),
  };
}

export async function requireStaffUserId(
  organizationPrisma: OrganizationPrismaClient,
  userId: string,
): Promise<StaffAuthorizationContext> {
  try {
    return await loadStaffAuthorizationContext(organizationPrisma, userId);
  } catch (error) {
    if (error instanceof AuthError && error.code === 'AUTH_STAFF_ACCESS_DENIED') {
      throw error;
    }
    throw error;
  }
}

export function requireOrganizationAdminRoles(roles: string[]): void {
  if (!hasOrganizationAdminRole(roles)) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Organization administrator access is required');
  }
}

export function requireStaffRoles(roles: string[]): void {
  if (!hasStaffRole(roles)) {
    throw new AuthError('AUTH_STAFF_ACCESS_DENIED', 403, 'Staff access is required');
  }
}
