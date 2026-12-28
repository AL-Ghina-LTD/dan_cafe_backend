import {
  OrganizationUserStatus,
  type OrganizationUser,
} from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { hasStaffRole } from '../roles/organizationRoleKeys';
import { isUserAccountLocked, loadRoleKeysForUser } from './userSessionHelpers';

/** Validates org user is allowed staff session tokens (login / password refresh). */
export async function assertStaffSessionUser(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
): Promise<{ user: OrganizationUser; roles: string[] }> {
  const user = await tx.organizationUser.findFirst({
    where: { id: userId },
  });

  if (!user || user.deletedAt) {
    throw new AuthError(
      'AUTH_ACCOUNT_NOT_AVAILABLE',
      403,
      'This account is not available',
    );
  }

  if (user.status === OrganizationUserStatus.DISABLED) {
    throw new AuthError('AUTH_ACCOUNT_DISABLED', 403, 'This account has been disabled');
  }

  if (isUserAccountLocked(user, now)) {
    throw new AuthError('AUTH_ACCOUNT_LOCKED', 403, 'This account is locked');
  }

  if (user.status !== OrganizationUserStatus.ACTIVE) {
    throw new AuthError(
      'AUTH_STAFF_ACCESS_DENIED',
      403,
      'Staff session is not available for this account',
    );
  }

  const roles = await loadRoleKeysForUser(tx, userId);
  if (user.isDeveloperAccount || !hasStaffRole(roles)) {
    throw new AuthError(
      'AUTH_STAFF_ACCESS_DENIED',
      403,
      'This account is not authorized for staff access',
    );
  }

  return { user, roles };
}
