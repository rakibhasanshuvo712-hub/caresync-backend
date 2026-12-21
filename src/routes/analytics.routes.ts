import { Router } from 'express';
import { getOperatorAnalytics } from '../controllers/misc.controller';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();

router.get(
  '/operator',
  authenticate,
  authorize('operator', 'admin'),
  getOperatorAnalytics,
);

export const analyticsRoutes = router;
