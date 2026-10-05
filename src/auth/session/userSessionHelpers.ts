import {
  OrganizationUserStatus,
  type OrganizationUser,
} from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

export function isUserAccountLocked(user: OrganizationUser, now: Date): boolean {
  if (user.status === OrganizationUserStatus.LOCKED) {
    return true;
  }
  if (user.passwordLockedUntil && user.passwordLockedUntil.getTime() > now.getTime()) {
    return true;
  }
  return false;
}

export async function loadRoleKeysForUser(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<string[]> {
  const rows = await tx.userRole.findMany({
    where: { userId },
    include: { role: { select: { key: true } } },
  });
  return rows.map((row) => row.role.key);
}
