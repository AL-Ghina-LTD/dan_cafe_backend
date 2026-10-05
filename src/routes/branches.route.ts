import { Router } from 'express';

import { getBranchById, getBranchMenu, getBranches } from '../branches/branches.controller';

const router = Router();

router.get('/', getBranches);
router.get('/:branchId/menu', getBranchMenu);
router.get('/:id', getBranchById);

export default router;
