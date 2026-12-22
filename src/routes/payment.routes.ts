import { Router } from 'express';
import { z } from 'zod';
import {
  getMyTransactions,
  initPayment,
  sslCancel,
  sslFail,
  sslIpn,
  sslSuccess,
} from '../controllers/payment.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const initSchema = z.object({
  appointmentId: z.string().min(1, 'appointmentId is required'),
});

// SSLCommerz gateway callbacks (public endpoints called directly by SSLCommerz)
router.post('/success', sslSuccess);
router.get('/success', sslSuccess);
router.post('/fail', sslFail);
router.get('/fail', sslFail);
router.post('/cancel', sslCancel);
router.get('/cancel', sslCancel);
router.post('/ipn', sslIpn);

// Legacy aliases kept for backwards compatibility
router.post('/sslcommerz/success', sslSuccess);
router.get('/sslcommerz/success', sslSuccess);
router.post('/sslcommerz/fail', sslFail);
router.get('/sslcommerz/fail', sslFail);
router.post('/sslcommerz/cancel', sslCancel);
router.get('/sslcommerz/cancel', sslCancel);
router.post('/sslcommerz/ipn', sslIpn);

// Protected payment endpoints
router.post('/init', authenticate, validateBody(initSchema), initPayment);
router.get('/my', authenticate, getMyTransactions);

export const paymentRoutes = router;
