import type { NextFunction, Request, Response } from 'express';

import { platformPrisma } from '../config/platformDb';
import { ORGANIZATION_SLUG_HEADER } from './constants';
import { TenantResolutionError } from './errors';
import { getTrustedRequestHostname } from './hostname';
import { organizationPrismaRegistry } from './tenantRegistry';
import { resolveTenant } from './tenantResolver.service';
import { isDevelopmentSlugHeaderAllowed } from './tenantMode';

/** Route prefixes that skip tenant resolution (legacy + future platform admin). */
export const TENANT_MIDDLEWARE_SKIP_PREFIXES = [
  '/api/health',
  '/api/platform',
  '/api-docs',
] as const;

export function shouldSkipTenantMiddleware(path: string): boolean {
  return TENANT_MIDDLEWARE_SKIP_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function readDevelopmentSlugHeader(req: Request): string | null {
  const raw = req.headers[ORGANIZATION_SLUG_HEADER];
  if (Array.isArray(raw)) {
    return raw[0] ?? null;
  }
  return raw ?? null;
}

export function tenantResolutionErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!(err instanceof TenantResolutionError)) {
    next(err);
    return;
  }

  res.status(err.statusCode).json({
    error: err.code,
    message: err.exposeMessage ? err.message : 'Tenant resolution failed',
  });
}

export async function tenantResolverMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (req.method === 'OPTIONS' || shouldSkipTenantMiddleware(req.path)) {
    next();
    return;
  }

  try {
    const trustedHostname = getTrustedRequestHostname(req.headers.host);
    const allowDevelopmentSlugHeader = isDevelopmentSlugHeaderAllowed();
    const developmentSlugHeader = allowDevelopmentSlugHeader
      ? readDevelopmentSlugHeader(req)
      : null;

    req.tenant = await resolveTenant(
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

    next();
  } catch (error) {
    if (error instanceof TenantResolutionError) {
      res.status(error.statusCode).json({
        error: error.code,
        message: error.exposeMessage ? error.message : 'Tenant resolution failed',
      });
      return;
    }

    next(error);
  }
}
