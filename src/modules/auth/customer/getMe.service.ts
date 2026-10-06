import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { assertCustomerSessionUser } from '../session/assertCustomerSessionUser';
import { toCustomerMeUser, type CustomerMeUser } from './customerMeUser';

export interface GetCustomerMeInput {
  organizationPrisma: OrganizationPrismaClient;
  userId: string;
  now?: Date;
}

export interface GetCustomerMeResult {
  user: CustomerMeUser;
  roles: string[];
}

export async function getCustomerMe(
  input: GetCustomerMeInput,
): Promise<GetCustomerMeResult> {
  const now = input.now ?? new Date();
  const prisma = input.organizationPrisma;

  const { user, roles } = await prisma.$transaction(async (tx) =>
    assertCustomerSessionUser(tx, input.userId, now),
  );

  return {
    user: toCustomerMeUser(user),
    roles,
  };
}

export function requireOrgAccessAuthUserId(userId: string | undefined): string {
  if (!userId) {
    throw new AuthError(
      'AUTH_ACCESS_TOKEN_INVALID',
      401,
      'Access token is invalid',
    );
  }
  return userId;
}
