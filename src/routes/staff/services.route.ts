import { Router } from 'express';

import {
  getStaffServicesEnquiries,
  getStaffServicesEnquiryById,
  patchStaffServicesEnquiry,
} from '../../controller/staff/services/staffServices.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireRoleMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  danServicesEnquiryListQuerySchema,
  danServicesIdParamSchema,
  patchDanServiceEnquiryStatusBodySchema,
} from '../../schema/danServices/danServices.schema';

const router = Router();

const requireStaff = requireRoleMiddleware('ADMIN', 'MANAGER', 'EMPLOYEE');

router.get(
  '/enquiries',
  orgAccessJwtMiddleware,
  requireStaff,
  validateRequest('danServices', { query: danServicesEnquiryListQuerySchema }),
  getStaffServicesEnquiries,
);

router.get(
  '/enquiries/:id',
  orgAccessJwtMiddleware,
  requireStaff,
  validateRequest('danServices', { params: danServicesIdParamSchema }),
  getStaffServicesEnquiryById,
);

router.patch(
  '/enquiries/:id',
  orgAccessJwtMiddleware,
  requireStaff,
  validateRequest('danServices', {
    params: danServicesIdParamSchema,
    body: patchDanServiceEnquiryStatusBodySchema,
  }),
  patchStaffServicesEnquiry,
);

export default router;
