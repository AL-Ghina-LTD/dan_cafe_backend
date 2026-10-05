import type { Request, Response } from 'express';

import { AuthError } from '../errors';
import { AuthConfigurationError } from '../otp/config';
import { verifyCustomerOtp } from './verifyOtp.service';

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
    const result = await verifyCustomerOtp({
      organizationId: req.tenant.organizationId,
      organizationSlug: req.tenant.organizationSlug,
      organizationPrisma: req.tenant.organizationPrisma,
      challengeIdRaw: req.body?.challengeId,
      otpRaw: req.body?.otp,
      phoneRaw: req.body?.phone,
      ipAddress: readClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: result,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        error: error.code,
        message: error.message,
      });
      return;
    }
    if (error instanceof AuthConfigurationError) {
      res.status(500).json({
        success: false,
        error: 'INTERNAL_ERROR',
        message: 'Authentication is not configured correctly',
      });
      return;
    }
    console.error('postCustomerOtpVerify failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}
