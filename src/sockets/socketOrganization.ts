import type { Socket } from 'socket.io';

type Handshake = Socket['handshake'];

import type { VerifiedOrgAccessToken } from '../modules/auth/jwt/verifyOrgAccessToken';
import { AuthError } from '../modules/auth/errors';
import { platformPrisma } from '../config/platformDb';
import { getTrustedRequestHostname } from '../tenant/hostname';
import { resolveTenant } from '../tenant/tenantResolver.service';
import { organizationPrismaRegistry } from '../tenant/tenantRegistry';
import { isDevelopmentSlugHeaderAllowed } from '../tenant/tenantMode';
import type { TenantContext } from '../tenant/types';
import { TenantResolutionError } from '../tenant/errors';
import { readOrganizationSlugHint } from './socketHandshake';

export function assertAccessTokenMatchesTenant(
  verified: VerifiedOrgAccessToken,
  tenant: TenantContext,
): void {
  if (
    verified.organizationId !== tenant.organizationId ||
    verified.organizationSlug !== tenant.organizationSlug
  ) {
    throw new AuthError(
      'AUTH_ACCESS_TENANT_MISMATCH',
      403,
      'Access token is not valid for this organization',
    );
  }
}

export async function resolveSocketTenant(handshake: Handshake): Promise<TenantContext> {
  const trustedHostname = getTrustedRequestHostname(handshake.headers.host);
  const allowDevelopmentSlugHeader = isDevelopmentSlugHeaderAllowed();
  const developmentSlugHeader = allowDevelopmentSlugHeader
    ? readOrganizationSlugHint(handshake)
    : null;

  try {
    return await resolveTenant(
      {
        trustedHostname,
        developmentSlugHeader,
        allowDevelopmentSlugHeader,
      },
      {
        platformPrisma,
        registry: organizationPrismaRegistry,
      },
    );
  } catch (error) {
    if (error instanceof TenantResolutionError) {
      throw error;
    }
    throw error;
  }
}
