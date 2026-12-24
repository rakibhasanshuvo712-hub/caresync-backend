import { Router } from 'express';
import { z } from 'zod';
import {
  getAdminAnalytics,
  getAdminDoctors,
  getAdminTransactions,
  getAdminUsers,
  updateUserRole,
  updateUserStatus,
  verifyDoctor,
} from '../controllers/admin.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const verifySchema = z.object({
  verificationStatus: z.enum(['pending', 'verified', 'rejected', 'suspended']),
  rejectionReason: z.string().trim().max(500).optional(),
});

const roleSchema = z.object({
  role: z.enum(['user', 'operator', 'admin']),
});

const statusSchema = z.object({
  isActive: z.boolean(),
});

router.use(authenticate, authorize('admin'));

router.get('/analytics', getAdminAnalytics);
router.get('/doctors', getAdminDoctors);
router.patch('/doctors/:id/verify', validateBody(verifySchema), verifyDoctor);
router.get('/users', getAdminUsers);
router.patch('/users/:id/role', validateBody(roleSchema), updateUserRole);
router.patch('/users/:id/status', validateBody(statusSchema), updateUserStatus);
router.get('/transactions', getAdminTransactions);

export const adminRoutes = router;
