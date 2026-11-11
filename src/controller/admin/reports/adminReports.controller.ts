import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import { getBranchSalesReport } from '../../../modules/reports/branchSalesReport.service';
import type { BranchSalesReportQuery } from '../../../schema/reports/reports.schema';
import { sendControllerError } from '../../../middleware/error/controllerError';

function requireTenant(req: Request, res: Response): boolean {
  if (!req.tenant) {
    res.status(500).json({
      success: false,
      error: 'AUTH_TENANT_REQUIRED',
      message: 'Tenant context is required',
    });
    return false;
  }
  return true;
}

function readStaffAuth(req: Request): NonNullable<Request['staffAuth']> {
  if (!req.staffAuth) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Staff authorization is required');
  }
  return req.staffAuth;
}

export async function getAdminBranchSalesReport(req: Request, res: Response): Promise<void> {
  if (!requireTenant(req, res)) {
    return;
  }

  try {
    const staff = readStaffAuth(req);
    const query = req.query as unknown as BranchSalesReportQuery;
    const from = new Date(query.from);
    const to = new Date(query.to);
    const report = await getBranchSalesReport({
      organizationPrisma: req.tenant!.organizationPrisma,
      staff,
      branchId: query.branchId,
      from,
      to,
    });
    res.status(200).json({ success: true, data: report });
  } catch (error) {
    sendControllerError(error, res, 'getAdminBranchSalesReport');
  }
}
