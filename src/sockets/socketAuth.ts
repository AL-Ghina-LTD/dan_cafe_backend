import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { loadStaffAuthorizationContext } from '../middleware/authorization/loadStaffAuthorization';
import { AuthError } from '../modules/auth/errors';
import { ORGANIZATION_ROLE_KEYS } from '../modules/auth/roles/organizationRoleKeys';
import { hasStaffRole } from '../modules/auth/roles/organizationRoleKeys';
import { assertCustomerSessionUser } from '../modules/auth/session/assertCustomerSessionUser';
import { loadRoleKeysForUser } from '../modules/auth/session/userSessionHelpers';
import {
  verifyOrgAccessToken,
  type VerifiedOrgAccessToken,
} from '../modules/auth/jwt/verifyOrgAccessToken';
import type { SocketPrincipal } from './socketTypes';

export function requireSocketAccessToken(token: string | null): VerifiedOrgAccessToken {
  if (!token) {
    throw new AuthError('AUTH_ACCESS_TOKEN_REQUIRED', 401, 'Access token is required');
  }
  return verifyOrgAccessToken(token);
}

export async function resolveSocketPrincipal(
  organizationPrisma: OrganizationPrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<SocketPrincipal> {
  const roles = await organizationPrisma.$transaction(async (tx) =>
    loadRoleKeysForUser(tx, userId),
  );

  if (hasStaffRole(roles)) {
    const staff = await loadStaffAuthorizationContext(organizationPrisma, userId, now);
    return {
      kind: 'staff',
      userId,
      staff,
    };
  }

  if (roles.includes(ORGANIZATION_ROLE_KEYS.CUSTOMER)) {
    await organizationPrisma.$transaction(async (tx) =>
      assertCustomerSessionUser(tx, userId, now),
    );
    return {
      kind: 'customer',
      userId,
    };
  }

  throw new AuthError(
    'AUTH_FORBIDDEN',
    403,
    'Socket access is not authorized for this account',
  );
}
