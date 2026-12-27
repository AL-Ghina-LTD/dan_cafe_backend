import type { Request, Response } from 'express';

import { requestCustomerOtp } from '../../../modules/auth/customer/requestOtp.service';
import { resolveOtpLocale } from '../../../modules/auth/otp/otpLocale';
import { sendControllerError } from '../../../middleware/error/controllerError';

function readClientIp(req: Request): string | null {
  const ip = req.ip?.trim();
  return ip && ip.length > 0 ? ip : null;
}

export async function postCustomerOtpRequest(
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
    const result = await requestCustomerOtp({
      organizationPrisma: req.tenant.organizationPrisma,
      organizationSlug: req.tenant.organizationSlug,
      phoneRaw: (req.body as { phone: string }).phone,
      ipAddress: readClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      locale: resolveOtpLocale(req),
    });

    res.status(200).json({
      success: true,
      message: 'OTP generated successfully',
      data: result,
    });
  } catch (error) {
    sendControllerError(error, res, 'postCustomerOtpRequest');
  }
}
