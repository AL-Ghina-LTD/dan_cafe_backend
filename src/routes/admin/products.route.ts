import { Router } from 'express';

import {
  postAdminProductImport,
  postAdminProductImportValidate,
} from '../../controller/admin/menu/products/adminProductImport.controller';
import {
  getAdminProductByIdHandler,
  getAdminProducts,
  patchAdminProductStatus,
  postAdminProduct,
  putAdminProduct,
} from '../../controller/admin/menu/products/adminProducts.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import {
  requireOrganizationAdminMiddleware,
  requireRoleMiddleware,
} from '../../middleware/authorization/staffAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  createProductBodySchema,
  productListQuerySchema,
  updateProductBodySchema,
} from '../../schema/menu/product.schema';
import { productImportBodySchema } from '../../schema/menu/productImport.schema';
import { isActivePatchBodySchema } from '../../schema/menu/shared.schema';

const router = Router();
const requireMenuRead = requireRoleMiddleware('ADMIN', 'MANAGER');

router.get(
  '/',
  orgAccessJwtMiddleware,
  requireMenuRead,
  validateRequest('menu', { query: productListQuerySchema }),
  getAdminProducts,
);
router.get('/:id', orgAccessJwtMiddleware, requireMenuRead, getAdminProductByIdHandler);
router.post(
  '/',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: createProductBodySchema }),
  postAdminProduct,
);
router.post(
  '/import/validate',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: productImportBodySchema }),
  postAdminProductImportValidate,
);
router.post(
  '/import',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: productImportBodySchema }),
  postAdminProductImport,
);
router.patch(
  '/:id/status',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: isActivePatchBodySchema }),
  patchAdminProductStatus,
);
router.put(
  '/:id',
  orgAccessJwtMiddleware,
  requireOrganizationAdminMiddleware,
  validateRequest('menu', { body: updateProductBodySchema }),
  putAdminProduct,
);

export default router;
