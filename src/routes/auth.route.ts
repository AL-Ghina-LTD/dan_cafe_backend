import { Router } from 'express';

import { postAuthLogout } from '../controller/auth/logout.controller';
import { postTokenRefresh } from '../controller/auth/refreshToken.controller';
import { getAuthMe } from '../controller/customer/auth/getMe.controller';
import { postCustomerOtpRequest } from '../controller/customer/auth/requestOtp.controller';
import { postCustomerOtpVerify } from '../controller/customer/auth/verifyOtp.controller';
import { getStaffAuthMe } from '../controller/staff/auth/getStaffMe.controller';
import { postStaffLogin } from '../controller/staff/auth/staffLogin.controller';
import { orgAccessJwtMiddleware } from '../middleware/auth/orgAccessJwt.middleware';
import { validateRequest } from '../middleware/validation/validate.middleware';
import {
  customerOtpRequestBodySchema,
  customerOtpVerifyBodySchema,
} from '../schema/auth/customerAuth.schema';
import { authLogoutBodySchema } from '../schema/auth/logout.schema';
import { staffLoginBodySchema } from '../schema/auth/staffAuth.schema';

const router = Router();

router.post(
  '/customer/otp/request',
  validateRequest('auth', { body: customerOtpRequestBodySchema }),
  postCustomerOtpRequest,
);
router.post(
  '/customer/otp/verify',
  validateRequest('auth', { body: customerOtpVerifyBodySchema }),
  postCustomerOtpVerify,
);
router.post(
  '/staff/login',
  validateRequest('auth', { body: staffLoginBodySchema }),
  postStaffLogin,
);
router.post('/token/refresh', postTokenRefresh);
router.get('/me', orgAccessJwtMiddleware, getAuthMe);
router.get('/staff/me', orgAccessJwtMiddleware, getStaffAuthMe);
router.post(
  '/logout',
  orgAccessJwtMiddleware,
  validateRequest('auth', { body: authLogoutBodySchema }),
  postAuthLogout,
);

export default router;
