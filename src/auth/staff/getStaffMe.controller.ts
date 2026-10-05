import type { Request, Response } from 'express';

import { AuthError } from '../errors';
import { requireOrgAccessAuthUserId } from '../customer/getMe.service';
import { getStaffMe } from './getStaffMe.service';

export async function getStaffAuthMe(req: Request, res: Response): Promise<void> {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return;
  }

  try {
    const userId = requireOrgAccessAuthUserId(req.orgAccessAuth?.userId);
    const result = await getStaffMe({
      organizationPrisma: req.tenant.organizationPrisma,
      userId,
    });

    res.status(200).json({
      success: true,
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
    console.error('getStaffAuthMe failed:', error);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}
