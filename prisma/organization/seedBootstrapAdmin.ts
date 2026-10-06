import {
  OrganizationUserStatus,
  type PrismaClient,
} from '@prisma/client-organization';

import { normalizeEmail } from '../../src/modules/auth/email/normalizeEmail';
import { BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH } from '../../src/modules/auth/password/password.config';
import { hashPassword } from '../../src/modules/auth/password/password.service';
import { ORGANIZATION_ROLE_KEYS } from '../../src/modules/auth/roles/organizationRoleKeys';

/**
 * Idempotent first organization ADMIN from environment (development/bootstrap only).
 * Never logs or overwrites an existing admin password.
 */
export async function seedBootstrapOrganizationAdmin(prisma: PrismaClient): Promise<void> {
  const emailRaw = process.env.ORGANIZATION_ADMIN_EMAIL;
  const password = process.env.ORGANIZATION_ADMIN_PASSWORD;
  const fullName =
    process.env.ORGANIZATION_ADMIN_FULL_NAME?.trim() || 'Organization Administrator';

  if (!emailRaw?.trim() || !password) {
    console.log(
      JSON.stringify({
        action: 'organization_seed_admin_skipped',
        reason:
          'Set ORGANIZATION_ADMIN_EMAIL and ORGANIZATION_ADMIN_PASSWORD to bootstrap first admin (dev only)',
      }),
    );
    return;
  }

  if (password.length < BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH) {
    throw new Error(
      `ORGANIZATION_ADMIN_PASSWORD must be at least ${BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH} characters`,
    );
  }

  const email = normalizeEmail(emailRaw);
  const adminRole = await prisma.role.findUnique({
    where: { key: ORGANIZATION_ROLE_KEYS.ADMIN },
  });
  if (!adminRole) {
    throw new Error('ADMIN role missing; run role seed first');
  }

  const existing = await prisma.organizationUser.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
      deletedAt: null,
    },
    include: {
      userRoles: { where: { roleId: adminRole.id }, select: { id: true } },
    },
  });

  if (existing) {
    if (existing.userRoles.length === 0) {
      await prisma.userRole.create({
        data: { userId: existing.id, roleId: adminRole.id },
      });
      console.log(
        JSON.stringify({
          action: 'organization_seed_admin_role_assigned',
          userId: existing.id,
          email,
        }),
      );
    } else {
      console.log(
        JSON.stringify({
          action: 'organization_seed_admin_exists',
          userId: existing.id,
          email,
          note: 'password unchanged',
        }),
      );
    }
    return;
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.organizationUser.create({
    data: {
      email,
      passwordHash,
      fullName,
      status: OrganizationUserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
      userRoles: {
        create: { roleId: adminRole.id },
      },
    },
  });

  console.log(
    JSON.stringify({
      action: 'organization_seed_admin_created',
      userId: user.id,
      email,
      warning: 'bootstrap-credentials-from-environment-not-for-production-logs',
    }),
  );
}
