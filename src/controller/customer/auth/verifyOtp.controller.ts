import type { Request, Response } from 'express';

import { verifyCustomerOtp } from '../../../modules/auth/customer/verifyOtp.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

function readClientIp(req: Request): string | null {
  const ip = req.ip?.trim();
  return ip && ip.length > 0 ? ip : null;
}

export async function postCustomerOtpVerify(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  try {
    const body = req.body as { phone: string; challengeId: string; otp: string };
    const result = await verifyCustomerOtp({
      organizationId: req.tenant.organizationId,
      organizationSlug: req.tenant.organizationSlug,
      organizationPrisma: req.tenant.organizationPrisma,
      challengeIdRaw: body.challengeId,
      otpRaw: body.otp,
      phoneRaw: body.phone,
      ipAddress: readClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerOtpVerify');
  }
}
