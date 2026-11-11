import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../auth/session/assertCustomerSessionUser';
import { parseInstallationId } from './deviceTokenInput';

export type RevokeCustomerDeviceTokenResult = {
  revoked: true;
  /** True when the device was already revoked (idempotent). */
  alreadyRevoked: boolean;
};

export async function revokeCustomerDeviceToken(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  installationIdRaw: unknown;
  now?: Date;
}): Promise<RevokeCustomerDeviceTokenResult> {
  const now = input.now ?? new Date();
  const installationId = parseInstallationId(input.installationIdRaw);

  return input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);

    const row = await tx.customerDeviceToken.findUnique({
      where: {
        customerUserId_installationId: {
          customerUserId: input.customerUserId,
          installationId,
        },
      },
    });

    if (!row) {
      return { revoked: true, alreadyRevoked: true };
    }

    if (row.revokedAt) {
      return { revoked: true, alreadyRevoked: true };
    }

    await tx.customerDeviceToken.update({
      where: { id: row.id },
      data: { revokedAt: now },
    });

    return { revoked: true, alreadyRevoked: false };
  });
}
