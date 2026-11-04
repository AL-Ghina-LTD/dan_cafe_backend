import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus } from '@prisma/client-organization';

import { getStaffCupRewardSummary } from '../cupRewards/getCustomerCupRewardSummary.service';
import { getCustomerLoyaltyBalance } from '../loyalty/getCustomerLoyaltySummary.service';
import { MembershipError } from './errors';
import { maskPhoneE164 } from './maskPhone';
import { hashMembershipToken, normalizeMembershipToken } from './membershipToken';

export type StaffMembershipLookupPublic = {
  displayName: string;
  maskedPhone: string | null;
  memberSince: string;
  membershipStatus: 'ACTIVE' | 'INACTIVE';
  pointsBalance: number;
  cupRewardsEnabled: boolean;
  cupCompletedProgress: number;
  cupRequiredPaidCups: number;
  cupAvailableFreeCups: number;
  cupNextRewardValue: string;
};

function resolveDisplayName(fullName: string | null | undefined): string {
  const trimmed = fullName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'Dan Cafe Member';
}

function membershipStatusForUser(status: OrganizationUserStatus): 'ACTIVE' | 'INACTIVE' {
  if (status === OrganizationUserStatus.ACTIVE) {
    return 'ACTIVE';
  }
  return 'INACTIVE';
}

export async function lookupMembershipByToken(input: {
  organizationPrisma: OrganizationPrismaClient;
  membershipTokenRaw: unknown;
}): Promise<StaffMembershipLookupPublic> {
  let token: string;
  try {
    token = normalizeMembershipToken(input.membershipTokenRaw);
  } catch (error) {
    if (error instanceof MembershipError) {
      throw error;
    }
    throw new MembershipError('MEMBERSHIP_INVALID', 400, 'Membership token format is invalid');
  }

  const tokenHash = hashMembershipToken(token);
  const row = await input.organizationPrisma.customerMembership.findUnique({
    where: { tokenHash },
    include: {
      customer: {
        select: {
          fullName: true,
          phoneE164: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!row || row.customer.deletedAt) {
    throw new MembershipError('MEMBERSHIP_NOT_FOUND', 404, 'Membership not found');
  }

  const [pointsBalance, cupSummary] = await Promise.all([
    getCustomerLoyaltyBalance({
      organizationPrisma: input.organizationPrisma,
      customerUserId: row.customerUserId,
    }),
    getStaffCupRewardSummary({
      organizationPrisma: input.organizationPrisma,
      customerUserId: row.customerUserId,
    }),
  ]);

  return {
    displayName: resolveDisplayName(row.customer.fullName),
    maskedPhone: maskPhoneE164(row.customer.phoneE164),
    memberSince: row.issuedAt.toISOString(),
    membershipStatus: membershipStatusForUser(row.customer.status),
    pointsBalance,
    cupRewardsEnabled: cupSummary.enabled,
    cupCompletedProgress: cupSummary.completedProgress,
    cupRequiredPaidCups: cupSummary.requiredPaidCups,
    cupAvailableFreeCups: cupSummary.availableRewards,
    cupNextRewardValue: cupSummary.nextRewardValue,
  };
}
