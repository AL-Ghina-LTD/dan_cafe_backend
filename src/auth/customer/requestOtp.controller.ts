import type { Request, Response } from 'express';

import { AuthError } from '../errors';
import { AuthConfigurationError } from '../otp/config';
import { requestCustomerOtp } from './requestOtp.service';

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
      phoneRaw: req.body?.phone,
      ipAddress: readClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    res.status(200).json({
      success: true,
      message: 'OTP generated successfully',
      data: result,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      const body: Record<string, unknown> = {
        success: false,
        error: error.code,
        message: error.message,
      };
      if (error.retryAfter !== undefined) {
        body.retryAfter = error.retryAfter;
      }
      res.status(error.statusCode).json(body);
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
    console.error('postCustomerOtpRequest failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}
