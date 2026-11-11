import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../auth/session/assertCustomerSessionUser';
import type { RegisterDeviceTokenInput } from './deviceTokenInput';

export type RegisterCustomerDeviceTokenResult = {
  registered: true;
  /** False when the same customer + installation row was updated (token rotation or heartbeat). */
  created: boolean;
};

export async function registerCustomerDeviceToken(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  payload: RegisterDeviceTokenInput;
  now?: Date;
}): Promise<RegisterCustomerDeviceTokenResult> {
  const now = input.now ?? new Date();
  const { fcmToken, installationId, platform, appVersion, locale } = input.payload;

  return input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);

    await tx.customerDeviceToken.updateMany({
      where: {
        fcmToken,
        revokedAt: null,
        NOT: {
          customerUserId: input.customerUserId,
          installationId,
        },
      },
      data: {
        revokedAt: now,
      },
    });

    const existing = await tx.customerDeviceToken.findUnique({
      where: {
        customerUserId_installationId: {
          customerUserId: input.customerUserId,
          installationId,
        },
      },
    });

    if (existing) {
      const conflictingActive = await tx.customerDeviceToken.findFirst({
        where: {
          fcmToken,
          revokedAt: null,
          id: { not: existing.id },
        },
      });
      if (conflictingActive) {
        await tx.customerDeviceToken.update({
          where: { id: conflictingActive.id },
          data: { revokedAt: now },
        });
      }

      await tx.customerDeviceToken.update({
        where: { id: existing.id },
        data: {
          fcmToken,
          platform,
          appVersion,
          locale,
          lastSeenAt: now,
          revokedAt: null,
        },
      });

      return { registered: true, created: false };
    }

    const conflictingActive = await tx.customerDeviceToken.findFirst({
      where: { fcmToken, revokedAt: null },
    });
    if (conflictingActive) {
      await tx.customerDeviceToken.update({
        where: { id: conflictingActive.id },
        data: { revokedAt: now },
      });
    }

    await tx.customerDeviceToken.create({
      data: {
        customerUserId: input.customerUserId,
        fcmToken,
        installationId,
        platform,
        appVersion,
        locale,
        lastSeenAt: now,
      },
    });

    return { registered: true, created: true };
  });
}
