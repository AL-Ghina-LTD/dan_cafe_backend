import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../middleware/authorization/loadStaffAuthorization';
import { userCanAccessBranch } from '../middleware/authorization/branchAccess';
import type { SocketPrincipal } from './socketTypes';

export function branchRoomName(organizationId: string, branchId: string): string {
  return `org:${organizationId}:branch:${branchId}`;
}

export function customerRoomName(organizationId: string, customerUserId: string): string {
  return `org:${organizationId}:customer:${customerUserId}`;
}

export async function resolveStaffSocketBranchIds(
  organizationPrisma: OrganizationPrismaClient,
  staff: StaffAuthorizationContext,
): Promise<string[]> {
  if (staff.isOrganizationAdmin) {
    const rows = await organizationPrisma.branch.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }
  return [...staff.assignedBranchIds];
}

export async function buildAuthorizedSocketRooms(
  organizationId: string,
  organizationPrisma: OrganizationPrismaClient,
  principal: SocketPrincipal,
): Promise<string[]> {
  if (principal.kind === 'customer') {
    return [customerRoomName(organizationId, principal.userId)];
  }

  const branchIds = await resolveStaffSocketBranchIds(organizationPrisma, principal.staff);
  return branchIds.map((branchId) => branchRoomName(organizationId, branchId));
}

export function staffMaySubscribeToBranchRoom(
  staff: StaffAuthorizationContext,
  branchId: string,
): boolean {
  return userCanAccessBranch(staff.roles, staff.assignedBranchIds, branchId);
}
