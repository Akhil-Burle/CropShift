import { Router } from 'express';

import { triggerDisaster } from '../controllers/disasterController.js';

const router = Router();

router.post('/trigger-disaster', triggerDisaster);

export default router;
