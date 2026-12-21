import { Router } from 'express';
import { z } from 'zod';
import {
  getMyTransactions,
  initPayment,
  sslCancel,
  sslFail,
  sslSandboxConfirm,
  sslSuccess,
} from '../controllers/payment.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const initSchema = z.object({
  appointmentId: z.string().min(1, 'appointmentId is required'),
});

// SSLCommerz gateway callbacks (public endpoints called by SSLCommerz redirect)
router.post('/sslcommerz/success', sslSuccess);
router.get('/sslcommerz/success', sslSuccess);
router.post('/sslcommerz/fail', sslFail);
router.get('/sslcommerz/fail', sslFail);
router.post('/sslcommerz/cancel', sslCancel);
router.get('/sslcommerz/cancel', sslCancel);
router.get('/sslcommerz/sandbox-confirm', sslSandboxConfirm);

// Protected payment endpoints
router.post('/init', authenticate, validateBody(initSchema), initPayment);
router.get('/my', authenticate, getMyTransactions);

export const paymentRoutes = router;
