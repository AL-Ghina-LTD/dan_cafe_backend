import { Router } from 'express';

import { getAuthMe } from '../auth/customer/getMe.controller';
import { postCustomerOtpRequest } from '../auth/customer/requestOtp.controller';
import { postCustomerOtpVerify } from '../auth/customer/verifyOtp.controller';
import { orgAccessJwtMiddleware } from '../auth/jwt/orgAccessJwt.middleware';
import { getStaffAuthMe } from '../auth/staff/getStaffMe.controller';
import { postStaffLogin } from '../auth/staff/staffLogin.controller';
import { postAuthLogout } from '../auth/token/logout.controller';
import { postTokenRefresh } from '../auth/token/refreshToken.controller';

const router = Router();

router.post('/customer/otp/request', postCustomerOtpRequest);
router.post('/customer/otp/verify', postCustomerOtpVerify);
router.post('/staff/login', postStaffLogin);
router.post('/token/refresh', postTokenRefresh);
router.get('/me', orgAccessJwtMiddleware, getAuthMe);
router.get('/staff/me', orgAccessJwtMiddleware, getStaffAuthMe);
router.post('/logout', orgAccessJwtMiddleware, postAuthLogout);

export default router;
