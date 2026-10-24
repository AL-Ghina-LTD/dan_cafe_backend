import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { MembershipError } from './errors';
import { ensureCustomerMembership } from './createCustomerMembership.service';

export type CustomerMembershipPublic = {
  membershipToken: string;
  memberSince: string;
  displayName: string;
};

function resolveDisplayName(fullName: string | null | undefined, fallback: string): string {
  const trimmed = fullName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

export async function getCustomerMembershipForUser(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
}): Promise<CustomerMembershipPublic> {
  const user = await input.organizationPrisma.organizationUser.findFirst({
    where: { id: input.customerUserId, deletedAt: null },
    select: { id: true, fullName: true, status: true },
  });

  if (!user) {
    throw new MembershipError('MEMBERSHIP_NOT_FOUND', 404, 'Membership not found');
  }

  if (user.status === OrganizationUserStatus.DISABLED) {
    throw new MembershipError('MEMBERSHIP_NOT_FOUND', 404, 'Membership not found');
  }

  const membership = await ensureCustomerMembership(
    input.organizationPrisma,
    input.customerUserId,
  );

  return {
    membershipToken: membership.membershipToken,
    memberSince: membership.issuedAt.toISOString(),
    displayName: resolveDisplayName(user.fullName, 'Dan Cafe Member'),
  };
}
