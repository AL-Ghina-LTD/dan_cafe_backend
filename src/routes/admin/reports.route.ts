import { Router } from 'express';

import { getAdminBranchSalesReport } from '../../controller/admin/reports/adminReports.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireRoleMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import { branchSalesReportQuerySchema } from '../../schema/reports/reports.schema';

const router = Router();

const requireSalesReportReader = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get(
  '/branch-sales',
  orgAccessJwtMiddleware,
  requireSalesReportReader,
  validateRequest('orders', { query: branchSalesReportQuerySchema }),
  getAdminBranchSalesReport,
);

export default router;
