import { Router } from 'express';

import { getMobileConfigHandler } from '../../controller/customer/mobileConfig.controller';

const router = Router();

router.get('/', getMobileConfigHandler);

export default router;