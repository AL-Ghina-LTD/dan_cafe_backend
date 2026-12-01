import { Router } from 'express';

import {
  getOwnServicesEnquiries,
  getOwnServicesEnquiryById,
  getServicesBusiness,
  getServicesCornerById,
  getServicesCornerChoices,
  getServicesCorners,
  getServicesCropById,
  getServicesCrops,
  getServicesHospitality,
  getServicesHub,
  getServicesPackageById,
  getServicesPackages,
  getServicesRoastery,
  postServicesEnquiry,
} from '../../controller/customer/services/services.controller';
import { orgAccessJwtMiddleware } from '../../middleware/auth/orgAccessJwt.middleware';
import { requireCustomerMiddleware } from '../../middleware/authorization/customerAuthorization.middleware';
import { validateRequest } from '../../middleware/validation/validate.middleware';
import {
  createDanServiceEnquiryBodySchema,
  danServicesCornerIdParamSchema,
  danServicesCropIdParamSchema,
  danServicesEnquiryListQuerySchema,
  danServicesIdParamSchema,
  danServicesPackageIdParamSchema,
  danServicesPaginationQuerySchema,
} from '../../schema/danServices/danServices.schema';

const router = Router();

router.get('/', getServicesHub);
router.get('/business', getServicesBusiness);
router.get('/roastery', getServicesRoastery);
router.get(
  '/crops',
  validateRequest('danServices', { query: danServicesPaginationQuerySchema }),
  getServicesCrops,
);
router.get(
  '/crops/:id',
  validateRequest('danServices', { params: danServicesCropIdParamSchema }),
  getServicesCropById,
);
router.get('/hospitality', getServicesHospitality);
router.get(
  '/corners',
  validateRequest('danServices', { query: danServicesPaginationQuerySchema }),
  getServicesCorners,
);
router.get(
  '/corners/:id',
  validateRequest('danServices', { params: danServicesCornerIdParamSchema }),
  getServicesCornerById,
);
router.get('/corner-choices', getServicesCornerChoices);
router.get(
  '/packages',
  validateRequest('danServices', { query: danServicesPaginationQuerySchema }),
  getServicesPackages,
);
router.get(
  '/packages/:id',
  validateRequest('danServices', { params: danServicesPackageIdParamSchema }),
  getServicesPackageById,
);

router.post(
  '/enquiries',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('danServices', { body: createDanServiceEnquiryBodySchema }),
  postServicesEnquiry,
);
router.get(
  '/enquiries',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('danServices', { query: danServicesEnquiryListQuerySchema }),
  getOwnServicesEnquiries,
);
router.get(
  '/enquiries/:id',
  orgAccessJwtMiddleware,
  requireCustomerMiddleware,
  validateRequest('danServices', { params: danServicesIdParamSchema }),
  getOwnServicesEnquiryById,
);

export default router;
