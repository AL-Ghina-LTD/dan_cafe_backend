import { Router } from 'express';
import { createAccount, getUser, healthCheck, login } from '../controller/client/user.controller';

const router = Router();

router.get('/health', healthCheck);
router.post('/create-account', createAccount);
router.post('/login', login);
router.get('/get-user', getUser);

export default router;
