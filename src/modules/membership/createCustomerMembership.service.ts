import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import {
  assertTokenDoesNotExposePii,
  generateMembershipToken,
  hashMembershipToken,
} from './membershipToken';

const MAX_TOKEN_COLLISION_RETRIES = 5;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === 'P2002'
  );
}

export type CustomerMembershipRecord = {
  id: string;
  customerUserId: string;
  membershipToken: string;
  tokenHash: string;
  issuedAt: Date;
};

export async function createCustomerMembershipForUser(
  tx: Prisma.TransactionClient,
  customerUserId: string,
  issuedAt: Date = new Date(),
): Promise<CustomerMembershipRecord> {
  const user = await tx.organizationUser.findFirst({
    where: { id: customerUserId, deletedAt: null },
    select: { id: true, phoneE164: true, email: true },
  });
  if (!user) {
    throw new Error('Customer user not found for membership creation');
  }

  for (let attempt = 0; attempt < MAX_TOKEN_COLLISION_RETRIES; attempt += 1) {
    const membershipToken = generateMembershipToken();
    assertTokenDoesNotExposePii(membershipToken, user);
    const tokenHash = hashMembershipToken(membershipToken);

    try {
      const row = await tx.customerMembership.create({
        data: {
          id: randomUUID(),
          customerUserId,
          membershipToken,
          tokenHash,
          issuedAt,
        },
      });
      return {
        id: row.id,
        customerUserId: row.customerUserId,
        membershipToken: row.membershipToken,
        tokenHash: row.tokenHash,
        issuedAt: row.issuedAt,
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await tx.customerMembership.findUnique({
          where: { customerUserId },
        });
        if (existing) {
          return {
            id: existing.id,
            customerUserId: existing.customerUserId,
            membershipToken: existing.membershipToken,
            tokenHash: existing.tokenHash,
            issuedAt: existing.issuedAt,
          };
        }
        continue;
      }
      throw error;
    }
  }

  throw new Error('Unable to allocate unique membership token');
}

export async function ensureCustomerMembership(
  organizationPrisma: OrganizationPrismaClient,
  customerUserId: string,
): Promise<CustomerMembershipRecord> {
  const existing = await organizationPrisma.customerMembership.findUnique({
    where: { customerUserId },
  });
  if (existing) {
    return {
      id: existing.id,
      customerUserId: existing.customerUserId,
      membershipToken: existing.membershipToken,
      tokenHash: existing.tokenHash,
      issuedAt: existing.issuedAt,
    };
  }

  return organizationPrisma.$transaction(async (tx) => {
    const raced = await tx.customerMembership.findUnique({
      where: { customerUserId },
    });
    if (raced) {
      return {
        id: raced.id,
        customerUserId: raced.customerUserId,
        membershipToken: raced.membershipToken,
        tokenHash: raced.tokenHash,
        issuedAt: raced.issuedAt,
      };
    }
    return createCustomerMembershipForUser(tx, customerUserId);
  });
}
