import { Router } from 'express';

import { rerouteTruckForDangerZone, triggerDisaster } from '../controllers/disasterController.js';

const router = Router();

router.post('/trigger-disaster', triggerDisaster);
router.post('/route-requests/:routeRequestId/reroute-for-danger-zone', rerouteTruckForDangerZone);

export default router;
