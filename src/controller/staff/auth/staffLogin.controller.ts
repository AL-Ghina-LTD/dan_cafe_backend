import type { Request, Response } from 'express';

import { staffLogin } from '../../../modules/auth/staff/staffLogin.service';
import { sendControllerError } from '../../../middleware/error/controllerError';
import type { StaffLoginBody } from '../../../schema/auth/staffAuth.schema';

function readClientIp(req: Request): string | null {
  const ip = req.ip?.trim();
  return ip && ip.length > 0 ? ip : null;
}

export async function postStaffLogin(req: Request, res: Response): Promise<void> {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  try {
    const { email, password } = req.body as StaffLoginBody;
    const result = await staffLogin({
      organizationId: req.tenant.organizationId,
      organizationSlug: req.tenant.organizationSlug,
      organizationPrisma: req.tenant.organizationPrisma,
      email,
      password,
      ipAddress: readClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'postStaffLogin');
  }
}
