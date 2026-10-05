import { Router } from 'express';

import { orgAccessJwtMiddleware } from '../auth/jwt/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../auth/authorization/staffAuthorization.middleware';
import {
  getAdminProductByIdHandler,
  getAdminProducts,
  patchAdminProductStatus,
  postAdminProduct,
  putAdminProduct,
} from '../menu/products/adminProducts.controller';

const router = Router();
const requireMenuRead = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get('/', orgAccessJwtMiddleware, requireMenuRead, getAdminProducts);
router.get('/:id', orgAccessJwtMiddleware, requireMenuRead, getAdminProductByIdHandler);
router.post('/', orgAccessJwtMiddleware, requireOrganizationAdminMiddleware, postAdminProduct);
router.patch(
  '/:id/status',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  patchAdminProductStatus,
);
router.put('/:id', orgAccessJwtMiddleware, requireOrganizationAdminMiddleware, putAdminProduct);

export default router;
