import type { Request, Response } from 'express';

import { refreshAccessToken } from '../../modules/auth/token/refreshToken.service';
import { sendControllerError } from '../../middleware/error/controllerError';

function readClientIp(req: Request): string | null {
  const ip = req.ip?.trim();
  return ip && ip.length > 0 ? ip : null;
}

export async function postTokenRefresh(req: Request, res: Response): Promise<void> {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  try {
    const result = await refreshAccessToken({
      organizationId: req.tenant.organizationId,
      organizationSlug: req.tenant.organizationSlug,
      organizationPrisma: req.tenant.organizationPrisma,
      refreshTokenRaw: req.body?.refreshToken,
      ipAddress: readClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'postTokenRefresh');
  }
}
