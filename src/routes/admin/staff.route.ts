import { Router } from 'express';

import {
  getAdminStaffById,
  getAdminStaffList,
  patchAdminStaffStatus,
  postAdminStaff,
  putAdminStaff,
  putAdminStaffBranches,
} from '../../controller/admin/staff/staff.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireOrganizationAdminMiddleware } from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  createStaffBodySchema,
  patchStaffStatusBodySchema,
  replaceStaffBranchesBodySchema,
  staffIdParamSchema,
  staffListQuerySchema,
  updateStaffBodySchema,
} from '../../schema/staff/staff.schema';

const router = Router();

const adminChain = [orgAccessJwtMiddleware, requireOrganizationAdminMiddleware] as const;

router.get(
  '/',
  ...adminChain,
  validateRequest('staff', { query: staffListQuerySchema }),
  getAdminStaffList,
);

router.post(
  '/',
  ...adminChain,
  validateRequest('staff', { body: createStaffBodySchema }),
  postAdminStaff,
);

router.get(
  '/:staffId',
  ...adminChain,
  validateRequest('staff', { params: staffIdParamSchema }),
  getAdminStaffById,
);

router.put(
  '/:staffId',
  ...adminChain,
  validateRequest('staff', { params: staffIdParamSchema, body: updateStaffBodySchema }),
  putAdminStaff,
);

router.patch(
  '/:staffId/status',
  ...adminChain,
  validateRequest('staff', {
    params: staffIdParamSchema,
    body: patchStaffStatusBodySchema,
  }),
  patchAdminStaffStatus,
);

router.put(
  '/:staffId/branches',
  ...adminChain,
  validateRequest('staff', {
    params: staffIdParamSchema,
    body: replaceStaffBranchesBodySchema,
  }),
  putAdminStaffBranches,
);

export default router;
