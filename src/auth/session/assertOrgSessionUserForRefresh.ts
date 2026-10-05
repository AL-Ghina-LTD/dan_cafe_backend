import { RefreshTokenAuthMethod } from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';
import type { OrganizationUser } from '@prisma/client-organization';

import { assertCustomerSessionUser } from './assertCustomerSessionUser';
import { assertStaffSessionUser } from './assertStaffSessionUser';

export async function assertOrgSessionUserForRefresh(
  tx: Prisma.TransactionClient,
  userId: string,
  authMethod: RefreshTokenAuthMethod,
  now: Date,
): Promise<{ user: OrganizationUser; roles: string[] }> {
  if (authMethod === RefreshTokenAuthMethod.PASSWORD) {
    return assertStaffSessionUser(tx, userId, now);
  }
  return assertCustomerSessionUser(tx, userId, now);
}
