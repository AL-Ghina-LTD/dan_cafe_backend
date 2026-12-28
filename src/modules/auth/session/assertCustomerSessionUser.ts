import {
  OrganizationUserStatus,
  type OrganizationUser,
} from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { isDeveloperSessionAllowed } from '../../developerOtp/developerOtpAccess';
import { AuthError } from '../errors';
import { ORGANIZATION_ROLE_KEYS } from '../roles/organizationRoleKeys';
import { isUserAccountLocked, loadRoleKeysForUser } from './userSessionHelpers';

const CUSTOMER_ROLE_KEY = ORGANIZATION_ROLE_KEYS.CUSTOMER;

/** Validates org user is allowed to receive customer session tokens (refresh / post-OTP). */
export async function assertCustomerSessionUser(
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
      'AUTH_CUSTOMER_ACCESS_DENIED',
      403,
      'Customer session is not available for this account',
    );
  }

  const roles = await loadRoleKeysForUser(tx, userId);
  if (!roles.includes(CUSTOMER_ROLE_KEY)) {
    throw new AuthError(
      'AUTH_CUSTOMER_ACCESS_DENIED',
      403,
      'This account is not registered for customer access',
    );
  }

  // Checked on every request, so switching Developer OTP off ends these sessions at once.
  if (user.isDeveloperAccount && !(await isDeveloperSessionAllowed(tx, user, now))) {
    throw new AuthError(
      'AUTH_ACCOUNT_NOT_AVAILABLE',
      403,
      'This account is not available',
    );
  }

  return { user, roles };
}
